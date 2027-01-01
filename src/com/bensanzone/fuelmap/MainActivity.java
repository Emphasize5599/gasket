package com.bensanzone.fuelmap;

import android.Manifest;
import android.app.Activity;
import android.app.ActivityManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.res.Configuration;
import android.graphics.Color;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceError;
import android.webkit.WebResourceResponse;
import android.webkit.CookieManager;
import android.net.http.HttpResponseCache;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.view.Gravity;
import java.io.File;
import java.util.HashMap;
import java.util.Map;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Single-activity shell. The UI lives in assets/web (Leaflet + OpenStreetMap tiles);
 * this class provides location (straight from the OS, no Google Play services needed,
 * so it works on GrapheneOS without sandboxed Play), Google Places API calls (done here
 * because the Places REST API has no browser CORS support), settings storage,
 * a monthly API-call guard, and the hand-off to Google Maps for directions.
 */
public class MainActivity extends Activity {
    private final java.util.concurrent.atomic.AtomicBoolean ridbCancel = new java.util.concurrent.atomic.AtomicBoolean();
    private static java.util.concurrent.ExecutorService trafficExecutor() {
        java.util.concurrent.ThreadPoolExecutor pool=(java.util.concurrent.ThreadPoolExecutor)java.util.concurrent.Executors.newFixedThreadPool(50);
        pool.setKeepAliveTime(30, java.util.concurrent.TimeUnit.SECONDS);
        pool.allowCoreThreadTimeOut(true);
        return pool;
    }
    private final java.util.concurrent.ExecutorService trafficRequests = trafficExecutor();
    private final java.util.concurrent.ExecutorService imageryRequests = trafficExecutor();
    private final java.util.concurrent.ExecutorService companionRequests = trafficExecutor();
    /** Open companion sockets by request, so the page can cancel a read (closing the socket ends it). */
    private final java.util.concurrent.ConcurrentHashMap<Integer, java.net.Socket> companionSockets = new java.util.concurrent.ConcurrentHashMap<>();
    private static java.lang.ref.WeakReference<MainActivity> queueActivity=new java.lang.ref.WeakReference<>(null);
    public static void queueTimeout(){MainActivity a=queueActivity.get();if(a!=null)a.js("window.onTripQueueTimeout&&onTripQueueTimeout()");}
    private void handleQueueIntent(Intent i){
        if(i==null||!i.getBooleanExtra("tripQueueOpen",false))return;i.removeExtra("tripQueueOpen");
        String payload="{car:"+q(i.getStringExtra("queueCar"))+",trip:"+q(i.getStringExtra("queueTrip"))+",site:"+q(i.getStringExtra("queueSite"))+"}";
        String code="window.onTripQueueOpen?onTripQueueOpen("+payload+"):(window.__pendingQueueOpen="+payload+")";if(pageReady)js(code);else pendingQueue=code;
    }
    private static boolean isGasWorker(String key) { return key != null && key.matches("gasweb(?:[2-9]|[1-4][0-9]|50)?"); }
    private static boolean isOemVin(String key) { return "toyotaparts".equals(key) || "lexusparts".equals(key) || "subaruparts".equals(key) || "kiaparts".equals(key) || "mazdaparts".equals(key) || "audiparts".equals(key); }
    private volatile int gasReaderRecycles = 0, gasRendererLosses = 0;

    private static final int REQ_LOC = 42, REQ_CAM = 43;
    private android.webkit.PermissionRequest camReq;   // the scanner's camera request, waiting for Android's prompt
    private static final String PREFS = "gasket";
    private static final String PLACES_URL = "https://places.googleapis.com/v1/places:searchText";
    private static final String FIELD_MASK =
            "places.id,places.displayName,places.location,places.formattedAddress,"
            + "places.addressComponents,places.types,places.fuelOptions,places.businessStatus,places.googleMapsUri,places.websiteUri";

    private WebView web;
    /** Google build: Google's map under the page (MapHost); null in the Libre build or without Play services. */
    private MapHost mapHost;
    // 0.0.589: the screen's top refresh rate while the map moves (gmapMotion)
    private volatile boolean fastRefresh;
    private float fastHz;
    // 0.0.593: the fast rate is wanted while the page's map moves (pageMotion, Bridge.gmapMotion) or Google's map
    // moves under a finger or a fling (nativeMotion); released 1.5 s after the last of them stops.
    private boolean pageMotion, nativeMotion;
    private final Runnable nativeMotionOff = new Runnable() { public void run() { nativeMotion(false); } };
    private void nativeMotion(boolean on) {
        main.removeCallbacks(nativeMotionOff);
        if (on && !nativeMotion) frameWatch(true);
        if (!on && nativeMotion) frameWatch(false);
        nativeMotion = on;
        setFastRefresh(pageMotion || nativeMotion);
    }

    // 0.0.593: drags and pinches over the map go to Google's map itself. Every touch reaches the page first; when it
    // lands on the map the page says so at once (Bridge.gmapGrab). When the finger then moves past Leaflet's 3 px drag
    // threshold or a second finger lands, the page gets a cancel and Google's map gets the gesture from its start, so
    // it moves with the finger on its own thread, with no page or bridge in between. A touch that doesn't move (a tap,
    // a long press) stays with the page, as do touches on the page's own controls. If the page's word comes after the
    // threshold, Leaflet has started dragging (and moving Google's map, as before 0.0.593); the hand-off then starts
    // Google's gesture where the fingers are.
    private volatile long mapGrabAt;
    private int touchMode;                 // 0 none, 1 undecided, 2 page, 3 Google's map
    private android.view.MotionEvent touchDown;
    private boolean touchLate;
    private float touchOffX, touchOffY;
    private boolean onWebTouch(View v, android.view.MotionEvent ev) {
        MapHost h = mapHost;
        int a = ev.getActionMasked();
        if (a == android.view.MotionEvent.ACTION_DOWN) {
            if (touchDown != null) { touchDown.recycle(); touchDown = null; }
            touchLate = false;
            touchMode = h != null && h.touchable() ? 1 : 2;
            if (touchMode == 1) touchDown = android.view.MotionEvent.obtain(ev);
            return false;
        }
        if (touchMode == 3) {
            if (h != null) forwardTouch(h, ev);
            if (a == android.view.MotionEvent.ACTION_UP || a == android.view.MotionEvent.ACTION_CANCEL) {
                touchMode = 0;
                // a gesture that never moved the map gets no idle report: let go of the fast rate anyway (a fling's
                // idle comes sooner and resets this)
                main.removeCallbacks(nativeMotionOff);
                main.postDelayed(nativeMotionOff, 4000);
            }
            return true;
        }
        if (touchMode != 1 || h == null || touchDown == null) return false;
        if (a == android.view.MotionEvent.ACTION_UP || a == android.view.MotionEvent.ACTION_CANCEL) { touchMode = 0; return false; }
        float slop = 3f * getResources().getDisplayMetrics().density;
        boolean moved = a == android.view.MotionEvent.ACTION_POINTER_DOWN || ev.getPointerCount() > 1
                || Math.hypot(ev.getX(0) - touchDown.getX(), ev.getY(0) - touchDown.getY()) > slop;
        if (!moved) return false;
        if (mapGrabAt < ev.getDownTime()) { touchLate = true; return false; }   // not (yet) known to be on the map
        takeTouch(v, h, ev);
        return true;
    }
    private void takeTouch(View web, MapHost h, android.view.MotionEvent ev) {
        android.view.MotionEvent cancel = android.view.MotionEvent.obtain(ev);
        cancel.setAction(android.view.MotionEvent.ACTION_CANCEL);
        web.onTouchEvent(cancel);           // Leaflet ends its drag / pinch
        cancel.recycle();
        touchMode = 3;
        int[] w = new int[2], m = new int[2];
        web.getLocationOnScreen(w); h.view().getLocationOnScreen(m);
        touchOffX = w[0] - m[0]; touchOffY = w[1] - m[1];
        nativeMotion(true);
        int n = ev.getPointerCount();
        // the first finger goes down where it went down (unless the page already dragged): the map then moves the
        // whole way with it
        sendTouch(h, ev, android.view.MotionEvent.ACTION_DOWN, 1, touchLate ? null : touchDown);
        for (int k = 1; k < n; k++)
            sendTouch(h, ev, android.view.MotionEvent.ACTION_POINTER_DOWN | (k << android.view.MotionEvent.ACTION_POINTER_INDEX_SHIFT), k + 1, null);
        if (ev.getActionMasked() == android.view.MotionEvent.ACTION_MOVE) forwardTouch(h, ev);
    }
    private void sendTouch(MapHost h, android.view.MotionEvent src, int action, int count, android.view.MotionEvent downAt) {
        android.view.MotionEvent.PointerProperties[] pp = new android.view.MotionEvent.PointerProperties[count];
        android.view.MotionEvent.PointerCoords[] pc = new android.view.MotionEvent.PointerCoords[count];
        for (int i = 0; i < count; i++) {
            pp[i] = new android.view.MotionEvent.PointerProperties(); src.getPointerProperties(i, pp[i]);
            pc[i] = new android.view.MotionEvent.PointerCoords(); src.getPointerCoords(i, pc[i]);
        }
        if (downAt != null) { pc[0].x = downAt.getX(); pc[0].y = downAt.getY(); }
        android.view.MotionEvent e = android.view.MotionEvent.obtain(src.getDownTime(), src.getEventTime(), action, count, pp, pc,
                src.getMetaState(), src.getButtonState(), 1f, 1f, src.getDeviceId(), 0, src.getSource(), src.getFlags());
        e.offsetLocation(touchOffX, touchOffY);
        h.view().dispatchTouchEvent(e);
        e.recycle();
    }
    private void forwardTouch(MapHost h, android.view.MotionEvent ev) {
        android.view.MotionEvent e = android.view.MotionEvent.obtain(ev);
        e.offsetLocation(touchOffX, touchOffY);
        h.view().dispatchTouchEvent(e);
        e.recycle();
    }
    /** 0.0.599: while Google's map moves under a finger, the page follows ~5 times a second so its stations and labels
     *  refresh during the gesture (GMap.follow live), not only when it stops. */
    private long liveFollowAt;
    static final int LIVE_FOLLOW_MS = 180;
    private void nativeMoving(double lat, double lng, float zoom) {
        long now = android.os.SystemClock.uptimeMillis();
        if (now - liveFollowAt < LIVE_FOLLOW_MS || !Double.isFinite(lat) || !Double.isFinite(lng) || !Float.isFinite(zoom)) return;
        liveFollowAt = now;
        js("window.GMap&&GMap.follow(" + lat + "," + lng + "," + zoom + ",1)");
    }
    /** Where Google's map stopped after a gesture: the page's map follows (gmap.js GMap.follow). */
    private void nativeIdle(double lat, double lng, float zoom) {
        if (!Double.isFinite(lat) || !Double.isFinite(lng) || !Float.isFinite(zoom)) return;
        js("window.GMap&&GMap.follow(" + lat + "," + lng + "," + zoom + ")");
        main.removeCallbacks(nativeMotionOff);
        main.postDelayed(nativeMotionOff, 1500);
    }
    // The app's frames while Google's map moves (its own drawing can't be timed from here; a stalled main thread or a
    // slow refresh rate shows): logged by the page as "Map motion frames" with source google.
    private android.view.Choreographer.FrameCallback frameCb;
    private final java.util.ArrayList<Long> frameNs = new java.util.ArrayList<>();
    private void frameWatch(boolean on) {
        if (on) {
            frameNs.clear();
            if (frameCb == null) frameCb = new android.view.Choreographer.FrameCallback() { public void doFrame(long t) {
                if (!nativeMotion) return;
                if (frameNs.size() < 20000) frameNs.add(t);
                android.view.Choreographer.getInstance().postFrameCallback(this);
            } };
            android.view.Choreographer.getInstance().postFrameCallback(frameCb);
            return;
        }
        if (frameCb != null) android.view.Choreographer.getInstance().removeFrameCallback(frameCb);
        int n = frameNs.size();
        if (n < 11) return;
        double[] gaps = new double[n - 1];
        for (int i = 1; i < n; i++) gaps[i - 1] = (frameNs.get(i) - frameNs.get(i - 1)) / 1e6;
        double total = (frameNs.get(n - 1) - frameNs.get(0)) / 1e6;
        double[] s = gaps.clone(); java.util.Arrays.sort(s);
        int over = 0; for (double g : gaps) if (g > 20) over++;
        try {
            JSONObject o = new JSONObject();
            o.put("fps", Math.round(gaps.length * 1000 / total));
            o.put("frames", gaps.length);
            o.put("medianMs", Math.round(s[s.length / 2] * 10) / 10.0);
            o.put("worstMs", Math.round(s[s.length - 1] * 10) / 10.0);
            o.put("over20ms", over);
            js("window.GMap&&GMap.nativeFrames(" + o + ")");
        } catch (Exception ignored) { }
    }

    /** Ask for the display's fastest mode at the current resolution (120 Hz on Pixels with Smooth display on) while the
     *  map moves, and the system's default otherwise. The user's Smooth display setting and Battery Saver still cap it.
     *  Window votes, plus the newer per-view vote (Android 15) and the map's own surface (it draws on its own thread). */
    private void setFastRefresh(boolean on) {
        if (on == fastRefresh) return;
        fastRefresh = on;
        try {
            android.view.Display d = getDisplay();
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            float hz = 0f;
            if (on && d != null) {
                android.view.Display.Mode cur = d.getMode(), best = cur;
                for (android.view.Display.Mode m : d.getSupportedModes())
                    if (m.getPhysicalWidth() == cur.getPhysicalWidth() && m.getPhysicalHeight() == cur.getPhysicalHeight() && m.getRefreshRate() > best.getRefreshRate()) best = m;
                lp.preferredDisplayModeId = best.getModeId();
                hz = best.getRefreshRate();
            } else lp.preferredDisplayModeId = 0;
            lp.preferredRefreshRate = hz;
            fastHz = hz;
            getWindow().setAttributes(lp);
            viewFrameRate(web, on);
            if (mapHost != null) { viewFrameRate(mapHost.view(), on); surfaceFrameRate(mapHost.view(), hz); }
        } catch (Throwable e) { android.util.Log.w("Gasket", "Refresh rate request failed", e); }
    }
    private static void viewFrameRate(View v, boolean on) {
        if (v == null || android.os.Build.VERSION.SDK_INT < 35) return;
        try {   // View.setRequestedFrameRate / REQUESTED_FRAME_RATE_CATEGORY_* (Android 15), by name: older SDK stubs lack them
            float cat = View.class.getField(on ? "REQUESTED_FRAME_RATE_CATEGORY_HIGH" : "REQUESTED_FRAME_RATE_CATEGORY_DEFAULT").getFloat(null);
            View.class.getMethod("setRequestedFrameRate", float.class).invoke(v, cat);
        } catch (Throwable ignored) { }
    }
    private static void surfaceFrameRate(View v, float hz) {
        if (v instanceof android.view.SurfaceView) {
            android.view.Surface s = ((android.view.SurfaceView) v).getHolder().getSurface();
            if (s != null && s.isValid()) {
                try { s.setFrameRate(hz, android.view.Surface.FRAME_RATE_COMPATIBILITY_DEFAULT, android.view.Surface.CHANGE_FRAME_RATE_ONLY_IF_SEAMLESS); }
                catch (Throwable ignored) { }
            }
            return;
        }
        if (v instanceof ViewGroup) { ViewGroup g = (ViewGroup) v; for (int i = 0; i < g.getChildCount(); i++) surfaceFrameRate(g.getChildAt(i), hz); }
    }
    private final Object camLock = new Object();
    private double camLat, camLng; private float camZoom; private int camMs; private boolean camPosted;
    private final Runnable camRun = new Runnable() { public void run() {
        double lat, lng; float zoom; int ms;
        synchronized (camLock) { camPosted = false; lat = camLat; lng = camLng; zoom = camZoom; ms = camMs; }
        if (mapHost != null) mapHost.camera(lat, lng, zoom, ms);
    } };
    private TextView startupText;
    private android.widget.LinearLayout startupLayout;
    private android.widget.ProgressBar startupSpinner;
    private long startupStarted, startupPrepared;
    // Aggregate only while AI is active. Frame timing is a diagnostic, not proof of visual corruption.
    private Window.OnFrameMetricsAvailableListener aiFrames;
    private long aiFrameCount, aiFrameSlow, aiFrameMax, aiFrameLost, aiFrameStarted;
    private String aiFrameBackend = "loading";
    private volatile boolean visualLogging = true;
    private android.os.HandlerThread frameThread;
    private final Object frameLock = new Object();
    private final long[] frameParts = new long[7];
    private boolean gpuTimingAvailable;
    private static final int[] FRAME_PART_IDS={android.view.FrameMetrics.DRAW_DURATION,android.view.FrameMetrics.SYNC_DURATION,android.view.FrameMetrics.COMMAND_ISSUE_DURATION,android.view.FrameMetrics.SWAP_BUFFERS_DURATION,android.view.FrameMetrics.GPU_DURATION,android.view.FrameMetrics.LAYOUT_MEASURE_DURATION,android.view.FrameMetrics.INPUT_HANDLING_DURATION};
    private long bucketFrames,bucketMax,bucketLost,bucketSlow,bucketStarted;
    private String framePhase="idle";
    private long frameGeneration;
    private long frameTickDue;
    private final Runnable frameTick = new Runnable(){public void run(){if(aiFrames==null||isDestroyed())return;emitFrameBucket("sample");frameTickDue=android.os.SystemClock.uptimeMillis()+5000;main.postDelayed(this,5000);}};
    private void emitFrameBucket(String reason){
        JSONObject stats=new JSONObject();
        synchronized(frameLock){try{
            long now=android.os.SystemClock.elapsedRealtime();stats.put("timestamp",System.currentTimeMillis());stats.put("monotonicMs",now);stats.put("phase",framePhase);stats.put("generationId",frameGeneration);stats.put("backend",aiFrameBackend);stats.put("reason",reason);
            stats.put("elapsedMs",now-bucketStarted);stats.put("frames",bucketFrames);stats.put("overDeadline",bucketSlow);stats.put("droppedMetricReports",bucketLost);stats.put("maxFrameMs",bucketMax/1e6);
            String[] names={"drawMaxMs","syncMaxMs","commandMaxMs","swapMaxMs","gpuMaxMs","layoutMaxMs","inputMaxMs"};for(int i=0;i<names.length;i++){stats.put(names[i],frameParts[i]/1e6);frameParts[i]=0;}stats.put("gpuTimingAvailable",gpuTimingAvailable);gpuTimingAvailable=false;
            stats.put("mainTimerLateMs",frameTickDue==0?0:Math.max(0,android.os.SystemClock.uptimeMillis()-frameTickDue));stats.put("windowFocus",hasWindowFocus());stats.put("hardwareAccelerated",web!=null&&web.isHardwareAccelerated());
            android.view.Display display=getWindowManager().getDefaultDisplay();stats.put("refreshHz",display.getRefreshRate());stats.put("displayState",display.getState());
            bucketFrames=bucketMax=bucketLost=bucketSlow=0;bucketStarted=now;
        }catch(Exception ignored){}}
        if(visualLogging)js("window.VisualDiagnostics&&VisualDiagnostics.nativeFrame("+stats.toString()+")");
    }
    private void aiStatusWithFrames(final JSONObject value) {
        main.post(() -> {
            if (isDestroyed()) return;
            if(value.optBoolean("diagnosticOnly")){js("window.onGemmaStatus&&onGemmaStatus("+value.toString()+")");return;}
            String phase = value.optString("phase"), task = value.optString("task");
            boolean active = visualLogging && "advice".equals(task) && ("load".equals(phase) || "generate".equals(phase) || "cancelling".equals(phase));
            if(aiFrames!=null&&(!phase.equals(framePhase)||value.optLong("generationId")!=frameGeneration))emitFrameBucket("phase_change");
            framePhase=phase;frameGeneration=value.optLong("generationId");
            if (active && aiFrames == null) {
                aiFrameCount = aiFrameSlow = aiFrameMax = aiFrameLost = 0;
                aiFrameStarted = android.os.SystemClock.elapsedRealtime(); aiFrameBackend = "loading";
                synchronized(frameLock){bucketStarted=aiFrameStarted;bucketFrames=bucketMax=bucketLost=bucketSlow=0;java.util.Arrays.fill(frameParts,0);}
                if(frameThread==null){frameThread=new android.os.HandlerThread("Gasket-frame-diagnostics",android.os.Process.THREAD_PRIORITY_BACKGROUND);frameThread.start();}
                aiFrames = (window, metrics, lost) -> {
                    if (metrics.getMetric(android.view.FrameMetrics.FIRST_DRAW_FRAME) == 1) return;
                    long ns = metrics.getMetric(android.view.FrameMetrics.TOTAL_DURATION);
                    long deadline = metrics.getMetric(android.view.FrameMetrics.DEADLINE);
                    synchronized(frameLock){if (ns >= 0) { aiFrameCount++; bucketFrames++;aiFrameMax = Math.max(aiFrameMax, ns);bucketMax=Math.max(bucketMax,ns);if (deadline > 0 && ns > deadline){aiFrameSlow++;bucketSlow++;} }
                    aiFrameLost += lost;bucketLost+=lost;
                    for(int i=0;i<FRAME_PART_IDS.length;i++)frameParts[i]=Math.max(frameParts[i],metrics.getMetric(FRAME_PART_IDS[i]));if(metrics.getMetric(android.view.FrameMetrics.GPU_DURATION)>=0)gpuTimingAvailable=true;}
                };
                getWindow().addOnFrameMetricsAvailableListener(aiFrames, new Handler(frameThread.getLooper()));
                frameTickDue=android.os.SystemClock.uptimeMillis()+5000;main.postDelayed(frameTick,5000);
            }
            if (active && value.has("backend")) aiFrameBackend = value.optString("backend");
            if (!active && aiFrames != null) {
                emitFrameBucket("finished");main.removeCallbacks(frameTick);
                getWindow().removeOnFrameMetricsAvailableListener(aiFrames); aiFrames = null;
                try {
                    JSONObject stats = new JSONObject(); stats.put("backend", aiFrameBackend);
                    stats.put("cpuOnly", value.optBoolean("cpuOnly")); stats.put("frames", aiFrameCount); stats.put("overDeadline", aiFrameSlow);
                    stats.put("maxFrameMs", Math.round(aiFrameMax / 10000.0) / 100.0); stats.put("droppedMetricReports", aiFrameLost);
                    stats.put("elapsedMs", android.os.SystemClock.elapsedRealtime() - aiFrameStarted);
                    stats.put("hardwareAccelerated", web != null && web.isHardwareAccelerated());
                    stats.put("device", android.os.Build.MODEL); stats.put("sdk", android.os.Build.VERSION.SDK_INT);
                    PackageInfo provider = WebView.getCurrentWebViewPackage(); if (provider != null) stats.put("webView", provider.versionName);
                    value.put("renderDiagnostics", stats);
                } catch (Exception ignored) { }
            }
            js("window.onGemmaStatus&&window.onGemmaStatus(" + value.toString() + ");");
        });
    }
    private GemmaService gemma;
    private synchronized GemmaService gemma() {
        if (gemma == null) gemma = new GemmaService(getApplicationContext(), new GemmaService.Listener() {
            public void status(JSONObject value) { aiStatusWithFrames(value); }
            public void result(int id, JSONObject value) { reply(id, value); }
        });
        gemma.setDiagnosticLogging(visualLogging);
        return gemma;
    }

    @Override public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW)
            for (SiteWorker worker : workers.values()) worker.releaseIfIdle();
        if (level >= android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW && mapHost != null) mapHost.lowMemory();
    }

    @Override protected void onDestroy() {
        for (SiteWorker worker : workers.values()) {
            worker.cancelIdleRelease();
            if (worker.readDeadline != null) main.removeCallbacks(worker.readDeadline);
            if (worker.view != null) { worker.view.stopLoading(); root.removeView(worker.view); worker.view.destroy(); worker.view = null; }
        }
        workers.clear();
        trafficRequests.shutdownNow();
        imageryRequests.shutdownNow();
        main.removeCallbacks(frameTick);if(frameThread!=null)frameThread.quitSafely();
        if (aiFrames != null) { getWindow().removeOnFrameMetricsAvailableListener(aiFrames); aiFrames = null; }
        synchronized (this) { if (gemma != null) { gemma.close(); gemma = null; } }
        if (mapHost != null) { mapHost.destroy(); mapHost = null; }
        super.onDestroy();
    }
    private boolean rendererRecoveryPending = false;
    private void noteRendererExit(String scope, android.webkit.RenderProcessGoneDetail detail) {
        AiDiagnostics.rendererExit(getApplicationContext(), scope, detail.didCrash(), detail.rendererPriorityAtExit());
        synchronized (this) { if (gemma != null) gemma.rendererLost("app".equals(scope)); }
    }
    private void recoverRendererUi() {
        if (rendererRecoveryPending) return;
        rendererRecoveryPending = true;
        getIntent().putExtra("rendererRecovery", true);
        main.post(new Runnable() { public void run() { recreate(); } });
    }
    /** Off-screen pages on each chain's own site, used to read that chain's official prices
     *  (see assets/<key>_worker.js). Each runs the same requests the site's own store finder makes. */
    private FrameLayout root;
    private TextView wmDone;
    private volatile SiteWorker verifying = null;
    private final Map<String, SiteWorker> workers = new HashMap<String, SiteWorker>();
    private LocationManager lm;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<LocationListener> listeners = new ArrayList<LocationListener>();
    private Location best;
    private boolean pageReady = false;
    private String pendingInsets = null;
    private String pendingShare = null;
    private String pendingQueue = null;
    private JSONObject pendingQueueNotification;
    private void queueNotificationPermission(){
        if(android.os.Build.VERSION.SDK_INT>=33&&hasWindowFocus()&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=PackageManager.PERMISSION_GRANTED&&!prefs().getBoolean("queueNotificationAsked",false)){
            prefs().edit().putBoolean("queueNotificationAsked",true).apply();requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},44);
        }
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        queueActivity=new java.lang.ref.WeakReference<>(this);
        startupStarted = android.os.SystemClock.elapsedRealtime();
        Window w = getWindow();
        // Edge-to-edge (enforced on Android 15+/16 anyway); the web UI pads itself with the real insets.
        w.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        w.getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);

        root = new FrameLayout(this);
        startupLayout=new android.widget.LinearLayout(this);
        startupLayout.setOrientation(android.widget.LinearLayout.VERTICAL);startupLayout.setGravity(Gravity.CENTER);
        int startupPad=(int)(24*getResources().getDisplayMetrics().density);startupLayout.setPadding(startupPad,startupPad,startupPad,startupPad);
        startupLayout.setBackgroundColor(isDark()?Color.rgb(16,18,22):Color.rgb(242,243,245));
        startupText = new TextView(this);
        startupText.setText("Gasket\n\nGetting ready…");
        startupText.setTextSize(22);startupText.setGravity(Gravity.CENTER);
        startupText.setTextColor(isDark() ? Color.rgb(128,178,255) : Color.rgb(11,95,217));
        startupText.setBackgroundColor(isDark() ? Color.rgb(16,18,22) : Color.rgb(242,243,245));
        startupLayout.addView(startupText,new android.widget.LinearLayout.LayoutParams(-1,-2));
        startupSpinner=new android.widget.ProgressBar(this);
        startupSpinner.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(isDark()?Color.rgb(128,178,255):Color.rgb(11,95,217)));
        int spinnerSize=(int)(32*getResources().getDisplayMetrics().density);
        android.widget.LinearLayout.LayoutParams spinnerParams=new android.widget.LinearLayout.LayoutParams(spinnerSize,spinnerSize);spinnerParams.topMargin=spinnerSize;
        startupLayout.addView(startupSpinner,spinnerParams);
        root.addView(startupLayout,new FrameLayout.LayoutParams(-1,-1));
        setContentView(root);
        applyBarIconColors();
        // Paint the native loading screen before migration and WebView creation.
        root.postOnAnimation(() -> root.post(() -> { if(!isFinishing()&&!isDestroyed())try{initializeApp();}catch(Exception e){android.util.Log.e("Gasket","Startup failed",e);if(startupSpinner!=null)startupSpinner.setVisibility(View.GONE);if(startupText!=null){startupText.setText("Gasket could not start.\n\nTap to retry.");startupText.setOnClickListener(v -> recreate());}} }));
    }

    private void initializeApp() {
        lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        // 0.0.595: start finding you now, while the WebView and the page's scripts load (the loading screen waits for
        // the first location result); the page's own locate() then gets this fix at once. Never asks for permission here.
        if (hasLocPerm()) { try { startLocation(); } catch (Exception e) { android.util.Log.w("Gasket", "Early location failed", e); } }

        migrateCarPictures();
        web = new WebView(this);
        web.setBackgroundColor(isDark() ? Color.rgb(16, 18, 22) : Color.rgb(242, 243, 245));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(new Bridge(), "Native");
        s.setMediaPlaybackRequiresUserGesture(false);   // the VIN scanner's camera preview starts after the permission prompt
        web.setWebChromeClient(new WebChromeClient() {
            // The VIN barcode scanner: video capture for the app's own page only (never a site, never the microphone),
            // after Android's camera permission
            @Override
            public void onPermissionRequest(final android.webkit.PermissionRequest r) {
                main.post(new Runnable() { public void run() {
                    boolean video = false;
                    for (String x : r.getResources()) if (android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(x)) video = true;
                    Uri o = r.getOrigin();
                    if (!video || o == null || !"file".equals(o.getScheme())) { r.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { r.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE}); return; }
                    if (camReq != null) camReq.deny();
                    camReq = r;
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAM);
                } });
            }
            @Override
            public void onPermissionRequestCanceled(android.webkit.PermissionRequest r) { if (camReq == r) camReq = null; }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url.startsWith("file:")) return false;
                openExternal(url);
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                String u = req.getUrl().toString();
                if (u.startsWith("https://tile.openstreetmap.org/")) return fetchTile(u);
                // 0.0.355: the rest list's pan-and-zoom satellite view (same tiles as its preview)
                if (SAT_TILE.matcher(u).matches() && "GET".equals(req.getMethod())) return fetchTile(u);
                for (String p : AI_FILES) if (u.startsWith(p) && "GET".equals(req.getMethod())) return aiFile(u);
                return null;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                if (pendingInsets != null) js(pendingInsets);
                if (pendingShare != null) { js(pendingShare); pendingShare = null; }
                if (pendingQueue != null) { js(pendingQueue); pendingQueue = null; }
            }
            @Override
            public boolean onRenderProcessGone(WebView gone, android.webkit.RenderProcessGoneDetail detail) {
                pageReady = false;
                noteRendererExit("app", detail);
                root.removeView(gone); gone.destroy();
                if (web == gone) web = null;
                recoverRendererUi();
                return true;
            }
        });
        web.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                float d = getResources().getDisplayMetrics().density;
                String call = "window.setInsets&&setInsets(" + (in.getSystemWindowInsetTop() / d) + ","
                        + (in.getSystemWindowInsetBottom() / d) + "," + (in.getSystemWindowInsetLeft() / d) + ","
                        + (in.getSystemWindowInsetRight() / d) + ")";
                pendingInsets = call;
                if (pageReady) js(call);
                return in;
            }
        });
        try {
            HttpResponseCache.install(new File(getCacheDir(), "tiles"), 80L * 1024 * 1024);
        } catch (Exception ignored) { }

        workers.put("walmart", new SiteWorker("walmart", "https://www.walmart.com/store-finder", "https://www.walmart.com/"));
        workers.put("murphy", new SiteWorker("murphy", "https://service.murphydriverewards.com/mapmodule/", "https://service.murphydriverewards.com/"));
        workers.put("gmaps", new SiteWorker("gmaps", "https://www.google.com/maps", "https://www.google.com/", true));
        workers.put("traffic", new SiteWorker("traffic", "https://www.google.com/maps", "https://www.google.com/", true));
        // A user-controlled picker must not replace the background Maps identity reader.
        workers.put("restmapschoose", new SiteWorker("restmapschoose", "https://www.google.com/maps", "https://www.google.com/", true));
        // Dedicated gas reader: never replaces an in-progress directions import.
        // Gas readers are created lazily for the configured pool, not at startup.
        // NHTSA's recall lookup by VIN: read in the background (siteRead), or shown to the user (siteShow)
        workers.put("nhtsa", new SiteWorker("nhtsa", "https://www.nhtsa.gov/recalls", "https://www.nhtsa.gov/"));
        // Tire Rack: a car's factory tire size, and the tires sold in that size (read in the background)
        workers.put("tirerack", new SiteWorker("tirerack", "https://www.tirerack.com/tires/brands", "https://www.tirerack.com/"));
        // Brave Search's AI answer: a car's fuel tank size (in the background, or shown to the user to finish it themselves)
        workers.put("brave", new SiteWorker("brave", "https://search.brave.com/", "https://search.brave.com/"));
        for (int lane = 1; lane <= 3; lane++) {
            String reader = "bravefeature" + lane;
            workers.put(reader, new SiteWorker(reader, "https://search.brave.com/", "https://search.brave.com/"));
        }

        // Tesla's charger map: Supercharger prices it publishes signed out (read in the background, a few sites at a time)
        workers.put("tesla", new SiteWorker("tesla", "https://www.tesla.com/findus", "https://www.tesla.com/"));
        // ChargePoint's public station page: the price each station's host set (one station per read)
        workers.put("chargepoint", new SiteWorker("chargepoint", "https://driver.chargepoint.com/", "https://driver.chargepoint.com/"));
        // ExxonMobil's station locator, asked from its own page (asked from outside it answers Access Denied): which
        // Exxon / Mobil stations take Walmart+
        workers.put("xom", new SiteWorker("xom", "https://www.exxonmobilfuels.com/en", "https://www.exxonmobilfuels.com/"));
        // Campendium's free-camping map (maps.campendium.com), read signed out for places near a route
        workers.put("campendium", new SiteWorker("campendium", "https://maps.campendium.com/", "https://maps.campendium.com/"));
        // Toyota's and Lexus's own parts stores, signed out: their "shop by VIN" lookup names the trim (grade) NHTSA can't
        workers.put("toyotaparts", new SiteWorker("toyotaparts", "https://autoparts.toyota.com/", "https://autoparts.toyota.com/"));
        workers.put("lexusparts", new SiteWorker("lexusparts", "https://parts.lexus.com/", "https://parts.lexus.com/"));
        workers.put("subaruparts", new SiteWorker("subaruparts", "https://parts.subaru.com/", "https://parts.subaru.com/"));
        workers.put("kiaparts", new SiteWorker("kiaparts", "https://parts.kia.com/", "https://parts.kia.com/"));
        workers.put("mazdaparts", new SiteWorker("mazdaparts", "https://parts.mazdausa.com/", "https://parts.mazdausa.com/"));
        workers.put("audiparts", new SiteWorker("audiparts", "https://parts.audiusa.com/", "https://parts.audiusa.com/"));
        for (SiteWorker sw : workers.values()) {
            if (sw.view == null) continue;
            // the hidden Google Maps page gets a desktop-sized window so it lays out like the desktop site
            if (sw.key.equals("gmaps") || sw.key.equals("traffic") || isGasWorker(sw.key)) root.addView(sw.view, new FrameLayout.LayoutParams(1280, 900));
            else root.addView(sw.view, new FrameLayout.LayoutParams(-1, -1));
        }
        // Google build: the native map sits directly under the page, above the hidden site readers. It stays hidden
        // until the page says its map is showing it (gmapShow), so a page that can't use it keeps OpenStreetMap.
        mapHost = MapHost.Factory.create(this, isDark());
        if (mapHost != null) {
            mapHost.view().setVisibility(View.INVISIBLE);
            root.addView(mapHost.view(), new FrameLayout.LayoutParams(-1, -1));
            mapHost.listen(new MapHost.Listener() {
                public void moveStarted() { nativeMotion(true); }
                public void idle(double lat, double lng, float zoom) { nativeIdle(lat, lng, zoom); }
                public void moving(double lat, double lng, float zoom) { nativeMoving(lat, lng, zoom); }
            });
            mapHost.start();
            if (!isFinishing()) mapHost.resume();
        }
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        if (mapHost != null) web.setOnTouchListener(this::onWebTouch);
        wmDone = new TextView(this);
        wmDone.setText("Done \u2014 back to the map");
        wmDone.setTextSize(17);
        wmDone.setTextColor(Color.WHITE);
        wmDone.setGravity(Gravity.CENTER);
        wmDone.setBackgroundColor(Color.rgb(11, 95, 217));
        wmDone.setVisibility(View.GONE);
        float dens = getResources().getDisplayMetrics().density;
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(-1, (int) (64 * dens), Gravity.BOTTOM);
        lp.bottomMargin = (int) (48 * dens);
        root.addView(wmDone, lp);
        wmDone.setOnClickListener(new View.OnClickListener() {
            public void onClick(View v) { endVerify(); }
        });
        if(startupLayout!=null)startupLayout.bringToFront();
        applyBarIconColors();
        boolean recoveringRenderer = getIntent().getBooleanExtra("rendererRecovery", false);
        getIntent().removeExtra("rendererRecovery");
        startupPrepared=android.os.SystemClock.elapsedRealtime()-startupStarted;
        web.loadUrl("file:///android_asset/web/index.html" + (recoveringRenderer ? "#restored" : ""));
        handleShare(getIntent());
        handleQueueIntent(getIntent());
    }

    private boolean isDark() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
    }

    private void applyBarIconColors() {
        int flags = getWindow().getDecorView().getSystemUiVisibility();
        int lightStatus = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR; // 0x2000
        int lightNav = 0x10; // SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR (API 26)
        if (isDark()) flags &= ~(lightStatus | lightNav);
        else flags |= (lightStatus | lightNav);
        getWindow().getDecorView().setSystemUiVisibility(flags);
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        applyBarIconColors();
        if (mapHost != null) mapHost.dark(isDark());
    }

    private void js(final String code) {
        main.post(new Runnable() {
            public void run() {
                if (web != null) web.evaluateJavascript(code, null);
            }
        });
    }

    private static String q(String s) {
        return JSONObject.quote(s == null ? "" : s);
    }

    // ---------------- OpenStreetMap tiles (identified, cached; OSM tile policy) ----------------

    private volatile String ua;

    /** How the app names itself to OpenStreetMap and other services (their usage policies ask apps to identify themselves). */
    private String userAgent() {
        if (ua == null) {
            String v = "?";
            try { v = getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception ignored) { }
            ua = "Gasket/" + v + " (https://github.com/Emphasize5599/gasket; " + getPackageName() + ")";
        }
        return ua;
    }

    // ---------------- the recall-rating model (severity.js): downloaded once, kept on the phone ----------------
    /** Where the small model and its runtime come from; each file is downloaded the first time and served from the phone after. */
    /** Key/value namespaces kept in storage (they cost a Google lookup, they're your saved trips, or the recall model's setup); the rest are cache. */
    static final java.util.Set<String> KV_STORAGE = new java.util.HashSet<String>(java.util.Arrays.asList("trips", "find", "routes", "routes2", "along", "ai", "carpics", "gasmeta", "pricehistory", "stationstore", "tolls", "chargerusage", "traffic", "restplaces", "xom"));

    /** Pictures are user data, including imported images. Upgrade the old cache without
     * overwriting a newer stored image or deleting the only copy if a move fails. */
    private synchronized void migrateCarPictures() {
        File oldDir = new File(getCacheDir(), "kv/carpics");
        File newDir = new File(getFilesDir(), "kv/carpics");
        File[] pictures = oldDir.listFiles();
        if (pictures == null || (!newDir.exists() && !newDir.mkdirs())) return;
        for (File old : pictures) {
            if (!old.isFile() || !old.getName().matches("[a-f0-9]{40}")) continue;
            File saved = new File(newDir, old.getName());
            if (saved.exists()) { old.delete(); continue; }
            if (old.renameTo(saved)) continue;
            File tmp = new File(newDir, old.getName() + ".migrating");
            try {
                java.io.FileInputStream in = new java.io.FileInputStream(old);
                java.io.FileOutputStream out = new java.io.FileOutputStream(tmp);
                try { byte[] buf = new byte[16384]; int n; while ((n = in.read(buf)) != -1) out.write(buf, 0, n); out.getFD().sync(); }
                finally { try { in.close(); } finally { out.close(); } }
                if (tmp.renameTo(saved)) old.delete();
            } catch (Exception ignored) { /* Keep the cache copy and retry next start/backup. */ }
            finally { tmp.delete(); }
        }
    }
    private static final String[] AI_FILES = { "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.1/dist/",
            "https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/main/" };

    private WebResourceResponse aiFile(String u) {
        try {
            // kept in the app's storage (a 46 MB download): "Clear cache" leaves it
            File dir = new File(getFilesDir(), "ai");
            dir.mkdirs();
            byte[] dg = MessageDigest.getInstance("SHA-1").digest(u.getBytes("UTF-8"));
            StringBuilder hx = new StringBuilder(); for (byte x : dg) hx.append(String.format("%02x", x & 0xff));
            File f = new File(dir, hx.toString());
            if (!f.exists() || f.length() == 0) {
                java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(u).openConnection();
                c.setConnectTimeout(15000); c.setReadTimeout(60000);
                int code = c.getResponseCode(), hops = 0;
                while ((code == 301 || code == 302 || code == 303 || code == 307 || code == 308) && hops++ < 5) {   // Hugging Face hands off to its file host
                    java.net.URL next = new java.net.URL(c.getURL(), c.getHeaderField("Location"));
                    c.disconnect();
                    if (!"https".equals(next.getProtocol())) return null;
                    c = (java.net.HttpURLConnection) next.openConnection(); c.setConnectTimeout(15000); c.setReadTimeout(60000);
                    code = c.getResponseCode();
                }
                if (code != 200) { c.disconnect(); return null; }
                File tmp = new File(dir, f.getName() + ".part");
                InputStream in = c.getInputStream(); java.io.FileOutputStream out = new java.io.FileOutputStream(tmp);
                byte[] buf = new byte[65536]; int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                out.close(); in.close(); c.disconnect();
                if (!tmp.renameTo(f)) return null;
            }
            String path = u.replaceAll("[?#].*$", "");
            String mime = path.endsWith(".wasm") ? "application/wasm" : path.endsWith(".js") || path.endsWith(".mjs") ? "text/javascript"
                    : path.endsWith(".json") ? "application/json" : "application/octet-stream";
            Map<String, String> h = new HashMap<String, String>();
            h.put("Access-Control-Allow-Origin", "*");
            return new WebResourceResponse(mime, mime.startsWith("text") || mime.endsWith("json") ? "UTF-8" : null, 200, "OK", h, new java.io.FileInputStream(f));
        } catch (Exception e) {
            return null;   // the page tries the network itself
        }
    }

    private static final java.util.regex.Pattern SAT_TILE = java.util.regex.Pattern.compile("^https://mt1\\.google\\.com/vt/lyrs=s&x=\\d{1,7}&y=\\d{1,7}&z=\\d{1,2}$");
    private WebResourceResponse fetchTile(String u) {
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
            c.setUseCaches(true);
            c.setConnectTimeout(10000);
            c.setReadTimeout(15000);
            c.setRequestProperty("User-Agent", userAgent());
            int st = c.getResponseCode();
            if (st != 200) return null;
            Map<String, String> h = new HashMap<String, String>();
            h.put("Access-Control-Allow-Origin", "*");
            h.put("Cache-Control", "max-age=604800");
            String type = c.getContentType();
            if (type == null || !type.startsWith("image/")) type = "image/png"; else if (type.indexOf(';') > 0) type = type.substring(0, type.indexOf(';')).trim();
            return new WebResourceResponse(type, null, 200, "OK", h, c.getInputStream());
        } catch (Exception e) {
            return null;
        }
    }

    // ---------------- official chain prices (off-screen site pages) ----------------

    class SiteWorker {
        final String key, home, origin;
        WebView view;
        int completedReads = 0;
        boolean ready = false;
        boolean readerDispatched = false;
        boolean nhtsaRecovered = false;
        final List<String> queue = new ArrayList<String>();

        int showReq = -1;   // set while the page is shown to the user by siteShow
        int readReq = -1;   // set while a page is read in the background by siteRead (answered once)
        String readCall = null;   // its reader: run on every load of the page (it may reload itself), once per load
        Runnable readDeadline = null;
        Runnable idleRelease = null;
        volatile boolean leanGasResources = true;
        boolean retriedGasResources = false;
        long gasReadStarted, gasRetryAt;
        String gasFirstStop = "";
        int gasFirstRows;
        JSONArray partialGasStores = null;
        String gasRequestedGrade = "regular";
        boolean gasCommandReady = false, gasCommandReusing = false, gasBatchRead = false;
        String gasTargetUrl = null;
        String verificationUrl = null;
        final java.util.concurrent.atomic.AtomicIntegerArray omittedGasResources = new java.util.concurrent.atomic.AtomicIntegerArray(4);

        // Isolate the NHTSA platform-data reset from the gas-reader completion path.
        boolean recoverNhtsa(int reqId, String json) {
            if ("nhtsa".equals(key) && !nhtsaRecovered && verifying != this && view != null && readCall != null) try {
                JSONObject answer = new JSONObject(json);
                int status = answer.optInt("status");
                if (!answer.optBoolean("blocked") && !answer.optBoolean("refused") && (answer.optBoolean("retryable") || status >= 500 && status <= 599 || "network".equals(answer.optString("code")))) {
                    nhtsaRecovered = true;
                    final int retryReq = reqId; final String at = view.getUrl();
                    if (at != null && at.startsWith("https://www.nhtsa.gov/recalls")) {
                        WebStorage.getInstance().deleteOrigin("https://www.nhtsa.gov");
                        WebStorage.getInstance().deleteOrigin("https://nhtsa.gov");
                        final Runnable reload = new Runnable() { public void run() {
                            if (readReq != retryReq || view == null || verifying == SiteWorker.this) return;
                            view.getSettings().setCacheMode(WebSettings.LOAD_NO_CACHE);
                            view.evaluateJavascript("try{localStorage.clear();sessionStorage.clear();}catch(e){}", new android.webkit.ValueCallback<String>() { public void onReceiveValue(String ignored) {
                                if (readReq == retryReq && view != null && verifying != SiteWorker.this) { ready = false; view.loadUrl(at); }
                            }});
                        }};
                        java.util.List<String[]> deletes = new ArrayList<String[]>();
                        CookieManager cm = CookieManager.getInstance();
                        for (String host : new String[]{"https://www.nhtsa.gov", "https://nhtsa.gov"}) {
                            String header = cm.getCookie(host);
                            if (header != null) for (String part : header.split(";")) {
                                String name = part.trim().split("=",2)[0]; if (name.length() == 0) continue;
                                for (String domain : new String[]{"", "; Domain=nhtsa.gov", "; Domain=.nhtsa.gov"}) deletes.add(new String[]{host,name+"=; Max-Age=0; Path=/"+domain});
                            }
                        }
                        final java.util.concurrent.atomic.AtomicInteger pending = new java.util.concurrent.atomic.AtomicInteger(deletes.size());
                        if (deletes.isEmpty()) reload.run();
                        else for (String[] cookie : deletes) cm.setCookie(cookie[0],cookie[1],new android.webkit.ValueCallback<Boolean>() { public void onReceiveValue(Boolean ignored) { if (pending.decrementAndGet()==0) reload.run(); }});
                        js("window.FLog&&FLog.info('recalls','Retrying NHTSA once after resetting only NHTSA website data')");
                        return true;
                    }
                }
            } catch (Exception ignored) { }
            return false;
        }

        void finishRead(int reqId, String json) {
            if (readReq != reqId) return;
            if (recoverNhtsa(reqId, json)) return;
            // Reused command lost its schema/session: reload THIS cell under the same request/deadline.
            if (isGasWorker(key) && (gasCommandReusing || gasBatchRead) && view != null) try {
                JSONObject reply = new JSONObject(json);
                if ("command_reload".equals(reply.optString("code")) && gasTargetUrl != null) {
                    gasCommandReusing = false; gasBatchRead = false; gasCommandReady = false; ready = false;
                    view.stopLoading(); view.loadUrl(gasTargetUrl); return;
                }
            } catch (Exception ignored) { }
            boolean keepGasPage = false;
            if ("traffic".equals(key)) try {
                JSONObject answer = new JSONObject(json); String check = answer.optString("verificationUrl", "");
                if (answer.optBoolean("blocked") && check.startsWith("https://www.google.com/sorry/")) verificationUrl = check;
            } catch (Exception ignored) { }
            if (("chargepoint".equals(key) || "tesla".equals(key) || "xom".equals(key) || isOemVin(key)) && view != null) {
                try { if (new JSONObject(json).optBoolean("blocked")) {
                    String at = view.getUrl(); if (at != null && at.startsWith(origin)) verificationUrl = at;
                } } catch (Exception ignored) { }
            }
            if ("restmaps".equals(key) && view != null) try {
                if (new JSONObject(json).optBoolean("blocked")) {String at=view.getUrl();if(at!=null&&(at.startsWith("https://www.google.com/")||at.startsWith("https://consent.google.com/")))verificationUrl=at;}
            } catch (Exception ignored) { }
            if (isGasWorker(key)) {
                try {
                    JSONObject answer = new JSONObject(json);
                    JSONArray stores = answer.optJSONArray("stores");
                    if(answer.optBoolean("blocked")&&view!=null){
                        String at=view.getUrl();
                        if(at!=null&&(at.startsWith("https://www.google.com/")||at.startsWith("https://consent.google.com/")))verificationUrl=at;
                    }
                    if (view != null && verifying != this && readCall != null
                            && GasReaderResources.retryFull(leanGasResources, answer.optBoolean("blocked"), answer.optBoolean("cancelled"), answer.optString("code"), stores == null ? 0 : stores.length())) {
                        String at = view.getUrl();
                        if (at != null && at.startsWith("https://www.google.com/maps/search/gas+stations/@")) {
                            // Same request, cookies and overall deadline; never retry restrictions or missing-grade prices.
                            partialGasStores = stores;
                            gasRetryAt = System.nanoTime() / 1000000L;
                            JSONObject firstDetail = answer.optJSONObject("detail");
                            gasFirstStop = firstDetail == null ? answer.optString("code") : firstDetail.optString("stopReason");
                            gasFirstRows = stores == null ? 0 : stores.length();
                            leanGasResources = false; retriedGasResources = true; ready = false;
                            view.stopLoading(); view.loadUrl(at); return;
                        }
                    }
                    JSONObject detail = answer.optJSONObject("detail");
                    if (detail == null) { detail = new JSONObject(); answer.put("detail", detail); }
                    if (partialGasStores != null && partialGasStores.length() > 0 && !answer.optBoolean("cancelled")) {
                        // Keep observations already obtained if recovery is restricted or has fewer results.
                        // Exact identity only; the newer record wins, including its price ambiguity checks.
                        Map<String,JSONObject> combined = new java.util.LinkedHashMap<String,JSONObject>();
                        for (JSONArray list : new JSONArray[] { partialGasStores, stores }) if (list != null) {
                            for (int i = 0; i < list.length(); i++) {
                                JSONObject station = list.optJSONObject(i); if (station == null) continue;
                                String identity = station.optString("featureId", station.optString("id"));
                                if (identity.length() > 0) combined.put(identity, station);
                            }
                        }
                        JSONArray merged = new JSONArray(); int priced = 0;
                        for (JSONObject station : combined.values()) {
                            merged.put(station); JSONObject prices = station.optJSONObject("prices");
                            JSONObject price = prices == null ? null : prices.optJSONObject(gasRequestedGrade);
                            if (price != null && price.optDouble("price", 0) > 0) priced++;
                        }
                        answer.put("stores", merged); detail.put("retainedPartialStores", partialGasStores.length());
                        detail.put("read", merged.length()); detail.put("priced", priced);
                    }
                    keepGasPage = !answer.optBoolean("blocked") && !answer.optBoolean("cancelled")
                            && answer.isNull("error") && detail.optBoolean("commandReusable") && "regular".equals(gasRequestedGrade);
                    gasCommandReady = keepGasPage;
                    detail.put("nativeCommandReused", gasCommandReusing);
                    detail.put("nativeReadMs", Math.max(0, System.nanoTime()/1000000L-gasReadStarted));
                    detail.put("leanResources", leanGasResources); detail.put("fullResourceRetry", retriedGasResources);
                    detail.put("retryElapsedMs", retriedGasResources ? Math.max(0, gasRetryAt - gasReadStarted) : 0);
                    detail.put("firstAttemptStopReason", gasFirstStop); detail.put("firstAttemptRows", gasFirstRows);
                    detail.put("omittedVisual", omittedGasResources.get(GasReaderResources.VISUAL));
                    detail.put("omittedGraphics", omittedGasResources.get(GasReaderResources.GRAPHICS));
                    detail.put("omittedTelemetry", omittedGasResources.get(GasReaderResources.TELEMETRY));
                    json = answer.toString();
                } catch (Exception ignored) { }
            }
            readReq = -1; readCall = null; partialGasStores = null;
            if (readDeadline != null) main.removeCallbacks(readDeadline);
            readDeadline = null;
            if ("brave".equals(key) && verifying == this && showReq < 0) endVerify();
            if (isGasWorker(key) && view != null && verifying != this) {
                completedReads++;
                // One stable document per lane; periodically recycle, or immediately clear failed/grade-specific reads.
                // A batch read covers many areas on one page: recycle that page sooner.
                if (keepGasPage && completedReads % (gasBatchRead ? 4 : 16) != 0) {
                    ready = true;
                    view.evaluateJavascript("performance.clearResourceTimings();", null);
                } else {
                    gasCommandReady = false; ready = false;
                    view.stopLoading(); view.loadUrl("about:blank"); view.clearHistory();
                }
                if (!gasCommandReady && completedReads % 4 == 0) {
                    final SiteWorker old = this;
                    main.post(new Runnable() { public void run() {
                        if (workers.get(old.key) != old || old.view == null || !ReaderRetention.canRelease(old.readReq, old.showReq, verifying == old, old.queue.size())) return;
                        // Only WebView RAM resource cache; never cookies, lookup answers or app storage.
                        gasReaderRecycles++;
                        root.removeView(old.view); old.view.destroy(); old.view = null;
                        // Recreate lazily for the next read; a paused lane must not retain a replacement WebView.
                    }});
                }
            }
            scheduleIdleRelease();
            js("window.onNativeResult&&onNativeResult(" + reqId + ",JSON.parse(" + q(json) + "))");
        }

        void cancelIdleRelease() { if (idleRelease != null) main.removeCallbacks(idleRelease); idleRelease = null; }
        boolean releaseIfIdle() {
            if (workers.get(key) != this || view == null || !ReaderRetention.canRelease(readReq, showReq, verifying == this, queue.size())) return false;
            cancelIdleRelease();
            view.stopLoading(); root.removeView(view); view.destroy(); view = null;
            ready = false; gasCommandReady = false; queue.clear(); return true;
        }
        void scheduleIdleRelease() {
            cancelIdleRelease();
            idleRelease = new Runnable() { public void run() { releaseIfIdle(); } };
            main.postDelayed(idleRelease, isGasWorker(key) ? 15000 : 1500);
        }

        SiteWorker(String key, String home, String origin) { this(key, home, origin, false); }

        SiteWorker(String key, String home, String origin, boolean desktop) { this(key, home, origin, desktop, false); }

        SiteWorker(String key, String home, String origin, boolean desktop, boolean createView) {
            this.key = key; this.home = home; this.origin = origin;
            if (!createView) return; // provider definitions allocate no renderer until a real request
            view = new WebView(MainActivity.this);
            WebSettings ws = view.getSettings();
            ws.setJavaScriptEnabled(true);
            ws.setDomStorageEnabled(true);
            if(isGasWorker(key) || "restmaps".equals(key)) {
                ws.setAllowFileAccess(false); ws.setAllowContentAccess(false);
                ws.setGeolocationEnabled(false); ws.setMediaPlaybackRequiresUserGesture(true);
                ws.setJavaScriptCanOpenWindowsAutomatically(false); ws.setSupportMultipleWindows(false);
            }
            // Station results/prices are text. Do not download map/photo tiles for invisible readers.
            if (isGasWorker(key)) ws.setBlockNetworkImage(true);
            if ("restmaps".equals(key)) ws.setBlockNetworkImage(true);
            if (desktop) {
                // Google Maps' desktop page is the one that spells out every stop's coordinates in its address
                ws.setUserAgentString("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36");
                ws.setUseWideViewPort(true);
                ws.setLoadWithOverviewMode(true);
            }
            CookieManager.getInstance().setAcceptCookie(true);
            CookieManager.getInstance().setAcceptThirdPartyCookies(view, true);
            view.addJavascriptInterface(new SiteBridge(key), "GasketSite");
            view.setWebChromeClient(new WebChromeClient());
            view.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                    // Google Maps' mobile site sends "open in the app" intent:// links a WebView can't load
                    // ("Webpage not available"); never follow a non-web link from a site page, stay where it is.
                    String scheme = String.valueOf(req.getUrl().getScheme()).toLowerCase(Locale.US);
                    return !"http".equals(scheme) && !"https".equals(scheme);
                }

                @Override
                public void onPageCommitVisible(WebView v, String url) {
                    // a background read (siteRead) starts its reader as soon as the page is drawn: some pages (NHTSA's)
                    // keep loading in the background for a long time, and the reader waits for its answer by itself
                    if (verifying == SiteWorker.this || readReq < 0 || !url.startsWith(SiteWorker.this.origin) || !url.equals(v.getUrl())) return;
                    if (isGasWorker(key)) v.clearHistory();
                    runRead();
                }

                @Override
                public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                    // Keep page JS, CSS, DOM/storage, fetch/XHR and pagination intact.
                    // Visible human-verification pages retain all resources.
                    if(isGasWorker(key) || "restmaps".equals(key)) {
                        String host=String.valueOf(req.getUrl().getHost()).toLowerCase(Locale.US);
                        String path=String.valueOf(req.getUrl().getPath()).toLowerCase(Locale.US);
                        int omitted = GasReaderResources.omission(host,path,req.getMethod(),req.isForMainFrame(),verifying == SiteWorker.this,leanGasResources);
                        if (omitted != GasReaderResources.ALLOW) {
                            omittedGasResources.incrementAndGet(omitted);
                            WebResourceResponse empty = new WebResourceResponse(path.endsWith(".wasm") ? "application/wasm" : "text/plain","UTF-8",new java.io.ByteArrayInputStream(new byte[0]));
                            // These local omissions must not poison the shared HTTP cache used by normal pages/recovery.
                            empty.setResponseHeaders(java.util.Collections.singletonMap("Cache-Control", "no-store"));
                            return empty;
                        }
                    }
                    return null;
                }

                @Override
                public void onPageFinished(WebView v, String url) {
                    if (readReq >= 0 && !url.equals(v.getUrl())) return; // a callback from the page we just left
                    String title = String.valueOf(v.getTitle()).toLowerCase(Locale.US);
                    boolean blocked = url.contains("/blocked") || url.contains("/sorry/") || ((isGasWorker(key) || "restmaps".equals(key)) && url.startsWith("https://consent.google.")) || title.contains("robot") || title.contains("access denied")
                            || title.contains("captcha") || title.contains("unusual traffic");
                    ready = !blocked && url.startsWith(SiteWorker.this.origin);
                    if (verifying == SiteWorker.this && showReq >= 0) {
                        // a page the user is looking at (siteShow): run its reader on every load (the page may reload itself);
                        // the app takes the first answer, and Done clears it
                        if (url.startsWith(SiteWorker.this.origin)) for (String call : queue) view.evaluateJavascript(call, null);
                        return;
                    }
                    if (verifying == SiteWorker.this && readReq < 0) {
                        if (ready) js("window.toast&&toast(" + q("Check passed. Tap Done.") + ")");
                        return;
                    }
                    // ChargePoint's same-origin interstitial can clear itself after loading.
                    // Its reader waits for a persistent visible challenge instead of prompting here.
                    if (readReq >= 0 && (!blocked || "chargepoint".equals(key)) && url.startsWith(SiteWorker.this.origin)) { runRead(); return; }
                    if (blocked) {
                        if (readReq >= 0) {
                            // a background read hit a check (a CAPTCHA page, Access Denied): never get past it, just say so
                            finishRead(readReq, "{\"blocked\":true,\"error\":\"Site access restricted\"}");
                        } else js("window.onSiteBlocked&&onSiteBlocked(" + q(SiteWorker.this.key) + ")");
                        queue.clear();
                    } else if (ready) {
                        runQueue();
                    }
                }

                @Override
                public void onReceivedError(WebView v, WebResourceRequest request, WebResourceError error) {
                    if (request.isForMainFrame() && readReq >= 0) {
                        finishRead(readReq, "{\"error\":\"Page could not load\",\"code\":\"network\"}");
                        ready = false;
                    }
                }

                @Override
                public void onReceivedHttpError(WebView v, WebResourceRequest request, WebResourceResponse response) {
                    // ChargePoint may draw only "Failed to load station details" when its data server
                    // returned a DataDome refusal. Do not mistake that for a missing device ID.
                    String host = String.valueOf(request.getUrl().getHost()).toLowerCase(Locale.US);
                    String path = String.valueOf(request.getUrl().getPath());
                    int dataStatus = response.getStatusCode();
                    if ("chargepoint".equals(key) && readReq >= 0 && (dataStatus == 403 || dataStatus == 429)
                            && (host.equals("chargepoint.com") || host.endsWith(".chargepoint.com"))
                            && path.matches(".*/v[23]/(?:station/.*|stations.*|map.*)")) {
                        // A data request can be retried by the SPA while it shows a spinner.
                        // Let the DOM reader distinguish recovery, a real visible challenge,
                        // and a persistent HTTP failure instead of opening verification early.
                        v.evaluateJavascript("window.__gasketChargePointHttpStatus=" + dataStatus + ";", null);
                        return;
                    }
                    if (!request.isForMainFrame() || readReq < 0) return;
                    int status = response.getStatusCode();
                    if ("chargepoint".equals(key) && (status == 403 || status == 429)) {
                        v.evaluateJavascript("window.__gasketChargePointHttpStatus=" + status + ";", null);
                        return;
                    }
                    if (status >= 400) {
                        finishRead(readReq, "{\"error\":\"HTTP " + status + "\",\"code\":\"http\",\"status\":" + status
                                + ",\"blocked\":" + (status == 403 || status == 429) + "}");
                        ready = false;
                    }
                }
                @Override
                public boolean onRenderProcessGone(WebView gone, android.webkit.RenderProcessGoneDetail detail) {
                    noteRendererExit(key, detail);
                    if (isGasWorker(key)) gasRendererLosses++;
                    root.removeView(gone); gone.destroy();
                    if (view == gone) view = null;
                    ready = false; queue.clear();
                    if (readReq >= 0) finishRead(readReq, "{\"cancelled\":true,\"code\":\"renderer\",\"error\":\"Website renderer stopped; completed prices were retained. Retry when ready.\"}");
                    if (verifying == SiteWorker.this) { verifying = null; recoverRendererUi(); }
                    return true;
                }
            });
        }

        /** A background read's reader, on the page as it is now (a page that reloads itself gets it again). */
        void runRead() {
            if (readCall == null || view == null) return;
            readerDispatched = true;
            // The document guards by request ID. A previous request or a callback from the old document must not
            // consume the new request; a real page reload needs the reader again because its JS was destroyed.
            view.evaluateJavascript((isGasWorker(key) ? "window.__gasketLeanResources=" + leanGasResources + ";" : "") + readCall, null);
        }

        void runQueue() {
            if (view == null) return;
            for (String call : queue) view.evaluateJavascript(call, null);
            queue.clear();
        }

        /** Open a specific page (a shared Google Maps link), then run the script once it has loaded. */
        void loadAndRun(String url, String call) {
            queue.clear();
            queue.add(call);
            ready = false;
            view.loadUrl(url);
        }

        void run(String call) {
            if (ready && view.getUrl() != null && view.getUrl().startsWith(origin)) {
                view.evaluateJavascript(call, null);
            } else {
                queue.clear();
                queue.add(call);
                view.loadUrl(home);
            }
        }
    }

    private SiteWorker ensureWorker(String key) {
        SiteWorker old = workers.get(key);
        if (old == null) {
            if (!isGasWorker(key) && !"restmaps".equals(key)) return null;
            SiteWorker fresh = new SiteWorker(key, "https://www.google.com/maps", "https://www.google.com/", true, true);
            workers.put(key, fresh);
            root.addView(fresh.view, 0, new FrameLayout.LayoutParams(1280, 900));
            return fresh;
        }
        if (old.view != null) { old.cancelIdleRelease(); return old; }
        boolean desktop = isGasWorker(key) || "gmaps".equals(key) || "traffic".equals(key) || "restmaps".equals(key) || "restmapschoose".equals(key);
        SiteWorker fresh = new SiteWorker(key, old.home, old.origin, desktop, true);
        fresh.verificationUrl = old.verificationUrl;
        workers.put(key, fresh);
        // The Maps picker is shown to the user: the desktop page (Maps' mobile site in a WebView only offers
        // "open in the app" links), laid out at the phone's own width rather than zoomed out to 1280 px.
        boolean shown = "restmapschoose".equals(key);
        if (shown) { fresh.view.getSettings().setUseWideViewPort(false); fresh.view.getSettings().setLoadWithOverviewMode(false); }
        root.addView(fresh.view, 0, new FrameLayout.LayoutParams(desktop && !shown ? 1280 : -1, desktop && !shown ? 900 : -1));
        return fresh;
    }

    public class SiteBridge {
        private final String key;
        SiteBridge(String key) { this.key = key; }

        @JavascriptInterface
        public void progress(int reqId, int done, int total) {
            js("window.onSiteProgress&&onSiteProgress(" + q(key) + "," + reqId + "," + done + "," + total + ")");
        }

        /** Called by the worker script; payload is data only and is parsed with JSON.parse on the app side. */
        @JavascriptInterface
        public void result(int reqId, String json) {
            final int id = reqId; final String payload = json;
            main.post(new Runnable() {
                public void run() {
                    SiteWorker w = workers.get(key);
                    if (w != null && w.readReq == id) { w.finishRead(id, payload); return; }
                    if ("brave".equals(key) && w != null && verifying == w && w.showReq == id) {
                        // A human completed any check; the reader supplies the answer,
                        // then return automatically without requiring copying or Done.
                        w.showReq = -1; w.queue.clear();
                        js("window.onNativeResult&&onNativeResult(" + id + ",JSON.parse(" + q(payload) + "))");
                        endVerify();
                        return;
                    }
                    // Ignore late/duplicate background replies. Visible reads and price workers use onSiteResult.
                    if ("tirerack".equals(key) || isGasWorker(key) || isOemVin(key) || (("nhtsa".equals(key) || "brave".equals(key)) && (w == null || w.showReq != id))) return;
                    if (w != null) w.scheduleIdleRelease();
                    js("window.onSiteResult&&onSiteResult(" + q(key) + "," + id + ",JSON.parse(" + q(payload) + "))");
                }
            });
        }
    }

    /**
     * A site's page shown to the user sits between the status bar and the Done button (with a gap above it), so the
     * page's own buttons (Brave's check, say) never end up under ours.
     */
    private void showMargins(SiteWorker w, boolean on) {
        ViewGroup.LayoutParams p = w.view.getLayoutParams();
        if (!(p instanceof FrameLayout.LayoutParams)) return;
        FrameLayout.LayoutParams lp = (FrameLayout.LayoutParams) p;
        float dens = getResources().getDisplayMetrics().density;
        lp.topMargin = on ? (int) (40 * dens) : 0;
        lp.bottomMargin = on ? (int) ((48 + 64 + 24) * dens) : 0;
        w.view.setLayoutParams(lp);
    }

    private void startVerify(SiteWorker w) {
        w.view.getSettings().setBlockNetworkImage(false);
        verifying = w;
        showMargins(w, true);
        w.view.loadUrl(w.verificationUrl != null ? w.verificationUrl : w.home);
        web.setVisibility(View.INVISIBLE);
        wmDone.setVisibility(View.VISIBLE);
        w.view.bringToFront();
        wmDone.bringToFront();
    }

    /** Show a site's page to the user, with the Done button, and run a reader script on it once it has loaded. */
    private void startShow(SiteWorker w, int reqId, String url, String call) {
        w.view.getSettings().setBlockNetworkImage(false);
        verifying = w;
        w.showReq = reqId;
        w.queue.clear();
        w.queue.add(call);
        showMargins(w, true);
        w.view.loadUrl(url);
        wmDone.setText("Done \u2014 back to Gasket");
        web.setVisibility(View.INVISIBLE);
        wmDone.setVisibility(View.VISIBLE);
        w.view.bringToFront();
        wmDone.bringToFront();
    }

    private void endVerify() {
        if (verifying != null && "restmapschoose".equals(verifying.key) && verifying.showReq >= 0) {
            final SiteWorker picker = verifying;
            final int request = picker.showReq;
            picker.showReq = -1;
            // Read the selected listing only when Done is tapped, never the initial search results.
            String script = "(function(){" + asset("web/restmaps.js") + "\nvar rows=RestMaps.extract(document,location.href),p=rows.find(function(r){return r.primary;});return p?{url:p.url,name:p.name,closure:p.closure,statusChecked:true}:{closed:true};})()";
            picker.view.evaluateJavascript(script, value -> {
                if (verifying != picker) return;
                js("window.onNativeResult&&onNativeResult(" + request + "," + (value == null || "null".equals(value) ? "{closed:true}" : value) + ")");
                endVerify();
            });
            return;
        }
        if (verifying != null && verifying.showReq >= 0) {
            // closed before (or after) the page answered: the app's call ends either way
            js("window.onNativeResult&&onNativeResult(" + verifying.showReq + ",{closed:true})");
            verifying.showReq = -1;
            verifying.queue.clear();
        }
        wmDone.setText("Done \u2014 back to the map");
        String key = verifying != null ? verifying.key : "";
        if (verifying != null) { verifying.verificationUrl=null;showMargins(verifying, false); if(isGasWorker(verifying.key)||"restmaps".equals(verifying.key))verifying.view.getSettings().setBlockNetworkImage(true); }
        SiteWorker closedReader = verifying;
        verifying = null;
        if (closedReader != null) closedReader.scheduleIdleRelease();
        wmDone.setVisibility(View.GONE);
        web.setVisibility(View.VISIBLE);
        web.bringToFront();
        wmDone.bringToFront();
        js("window.onSiteVerified&&onSiteVerified(" + q(key) + ")");
    }

    private String asset(String name) {
        try {
            InputStream is = getAssets().open(name);
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
            is.close();
            return bo.toString("UTF-8");
        } catch (Exception e) {
            return "";
        }
    }

    @Override
    public void onBackPressed() {
        if(web==null||startupText!=null){super.onBackPressed();return;}
        if (verifying != null) { endVerify(); return; }
        web.evaluateJavascript("window.onBack?onBack():false", new android.webkit.ValueCallback<String>() {
            public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) MainActivity.super.onBackPressed();
            }
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        pageMotion = false; nativeMotion(false);   // 0.0.589: never keep the fast refresh rate in the background
        setFastRefresh(false);
        js("window.VisualDiagnostics&&VisualDiagnostics.lifecycle('native_pause')");
        if (mapHost != null) mapHost.pause();
        stopLocation();
    }
    @Override protected void onStart(){super.onStart();if(mapHost!=null)mapHost.start();}
    @Override protected void onStop(){if(mapHost!=null)mapHost.stop();super.onStop();}
    @Override protected void onResume(){super.onResume();if(mapHost!=null)mapHost.resume();js("window.VisualDiagnostics&&VisualDiagnostics.lifecycle('native_resume')");}
    @Override public void onWindowFocusChanged(boolean focus){super.onWindowFocusChanged(focus);js("window.VisualDiagnostics&&VisualDiagnostics.lifecycle('native_focus_"+focus+"')");}

    // ---------------- location (OS LocationManager; GPS + network/fused if present) ----------------

    private boolean hasLocPerm() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void startLocation() {
        if (!hasLocPerm()) {
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_LOC);
            return;
        }
        Location prior = best;   // 0.0.595: a fix from the early start (before the page could hear it)
        stopLocation();
        best = null;
        List<String> providers = lm.getProviders(true);
        if (providers.isEmpty()) {
            js("window.onLocationError&&onLocationError(" + q("Location is turned off. Enable it in quick settings.") + ")");
            return;
        }
        if (prior != null && System.currentTimeMillis() - prior.getTime() < 120000) consider(prior);
        for (String p : providers) {
            if ("passive".equals(p)) continue;
            try {
                Location last = lm.getLastKnownLocation(p);
                if (last != null && System.currentTimeMillis() - last.getTime() < 10 * 60 * 1000) consider(last);
            } catch (SecurityException ignored) { }
        }
        for (String p : providers) {
            if ("passive".equals(p)) continue;
            LocationListener l = new LocationListener() {
                public void onLocationChanged(Location loc) { consider(loc); }
                public void onStatusChanged(String pr, int st, Bundle b) { }
                public void onProviderEnabled(String pr) { }
                public void onProviderDisabled(String pr) { }
            };
            try {
                lm.requestLocationUpdates(p, 2000, 5, l, Looper.getMainLooper());
                listeners.add(l);
            } catch (SecurityException ignored) { } catch (IllegalArgumentException ignored) { }
        }
        // Save battery: stop listening after 45 s; the user can tap "locate" again.
        main.postDelayed(new Runnable() { public void run() { stopLocation(); } }, 45000);
    }

    private void consider(Location loc) {
        if (best == null || loc.getAccuracy() <= best.getAccuracy() || loc.getTime() - best.getTime() > 15000) {
            best = loc;
            js("window.onLocation&&onLocation(" + loc.getLatitude() + "," + loc.getLongitude() + "," + loc.getAccuracy() + ")");
        }
        if (loc.getAccuracy() > 0 && loc.getAccuracy() < 25) stopLocation();
    }

    private void stopLocation() {
        for (LocationListener l : listeners) {
            try { lm.removeUpdates(l); } catch (SecurityException ignored) { }
        }
        listeners.clear();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        if(code==44){if(pendingQueueNotification!=null&&android.os.Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")==PackageManager.PERMISSION_GRANTED){JSONObject p=pendingQueueNotification;TripQueueService.alert(this,p.optString("title"),p.optString("text"),p.optString("car"),p.optString("trip"),p.optString("site"));}pendingQueueNotification=null;return;}
        if (code == REQ_CAM) {
            android.webkit.PermissionRequest r = camReq; camReq = null;
            if (r == null) return;
            if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) r.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else r.deny();   // the page says to allow it in settings or type the VIN
            return;
        }
        if (code != REQ_LOC) return;
        if (hasLocPerm()) startLocation();
        else js("window.onLocationError&&onLocationError(" + q("Location permission denied. You can still pan the map and tap 'Search this area'.") + ")");
    }

    // ---------------- external apps ----------------

    private void openExternal(String url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (ActivityNotFoundException e) {
            js("window.toast&&toast(" + q("No app can open that link.") + ")");
        }
    }

    private String certSha1() {
        try {
            PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), PackageManager.GET_SIGNATURES);
            Signature sig = pi.signatures[0];
            byte[] dg = MessageDigest.getInstance("SHA-1").digest(sig.toByteArray());
            StringBuilder sb = new StringBuilder();
            for (byte b : dg) sb.append(String.format(Locale.US, "%02X", b));
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    private static String monthKey() {
        return "calls_" + new SimpleDateFormat("yyyy-MM", Locale.US).format(new Date());
    }

    // ---------------- Places API ----------------

    private String placesSearch(String apiKey, String text, double minLat, double minLng, double maxLat, double maxLng)
            throws Exception {
        return placesSearch(apiKey,text,minLat,minLng,maxLat,maxLng,null);
    }
    private String placesSearch(String apiKey, String text, double minLat, double minLng, double maxLat, double maxLng, String pageToken)
            throws Exception {
        JSONObject body = new JSONObject();
        body.put("textQuery", text);
        body.put("includedType", "gas_station");
        body.put("pageSize", 20);
        if(pageToken!=null)body.put("pageToken",pageToken);
        JSONObject rect = new JSONObject();
        rect.put("low", new JSONObject().put("latitude", minLat).put("longitude", minLng));
        rect.put("high", new JSONObject().put("latitude", maxLat).put("longitude", maxLng));
        body.put("locationRestriction", new JSONObject().put("rectangle", rect));

        HttpURLConnection c = (HttpURLConnection) new URL(PLACES_URL).openConnection();
        c.setRequestMethod("POST");
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        c.setDoOutput(true);
        c.setRequestProperty("Content-Type", "application/json");
        c.setRequestProperty("X-Goog-Api-Key", apiKey);
        c.setRequestProperty("X-Goog-FieldMask", FIELD_MASK+",nextPageToken");
        // Lets the key be restricted to this app in Google Cloud Console.
        c.setRequestProperty("X-Android-Package", getPackageName());
        c.setRequestProperty("X-Android-Cert", certSha1());
        OutputStream os = c.getOutputStream();
        os.write(body.toString().getBytes("UTF-8"));
        os.close();
        int status = c.getResponseCode();
        InputStream is = status >= 400 ? c.getErrorStream() : c.getInputStream();
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        if (is != null) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
            is.close();
        }
        String resp = bo.toString("UTF-8");
        if (status >= 400) {
            String msg = resp;
            try { msg = new JSONObject(resp).getJSONObject("error").getString("message"); } catch (Exception ignored) { }
            throw new Exception("Google Places error " + status + ": " + msg);
        }
        return resp;
    }

    // ---------------- trip planning: Google Routes + along-route Places search, link resolving, EPA data ----------------

    private static final String ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes";
    private static final String ROUTES_MASK = "routes.description,routes.routeLabels,routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,"
            + "routes.legs.distanceMeters,routes.legs.duration,routes.legs.steps.distanceMeters,routes.legs.steps.staticDuration,routes.legs.steps.navigationInstruction,"
            + "routes.travelAdvisory.tollInfo";
    private static final String ALONG_MASK = FIELD_MASK + ",routingSummaries,nextPageToken";

    private static String hereMonthKey() {
        return "hcalls_" + new SimpleDateFormat("yyyy-MM", Locale.US).format(new Date());
    }

    private static String routeMonthKey() {
        return "rcalls_" + new SimpleDateFormat("yyyy-MM", Locale.US).format(new Date());
    }

    private static String readAll(InputStream is) throws Exception {
        ByteArrayOutputStream bo = new ByteArrayOutputStream();
        if (is != null) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
            is.close();
        }
        return bo.toString("UTF-8");
    }

    private String googlePost(String url, String apiKey, String mask, String body, String what) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod("POST");
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setDoOutput(true);
        c.setRequestProperty("Content-Type", "application/json");
        c.setRequestProperty("X-Goog-Api-Key", apiKey);
        c.setRequestProperty("X-Goog-FieldMask", mask);
        c.setRequestProperty("X-Android-Package", getPackageName());
        c.setRequestProperty("X-Android-Cert", certSha1());
        OutputStream os = c.getOutputStream();
        os.write(body.getBytes("UTF-8"));
        os.close();
        int status = c.getResponseCode();
        String resp = readAll(status >= 400 ? c.getErrorStream() : c.getInputStream());
        if (status >= 400) {
            String msg = resp;
            try { msg = new JSONObject(resp).getJSONObject("error").getString("message"); } catch (Exception ignored) { }
            throw new Exception(what + " error " + status + ": " + msg);
        }
        return resp;
    }

    private static boolean hostAllowed(String url, String[] hosts) {
        try {
            String h = new URL(url).getHost().toLowerCase(Locale.US);
            if (!url.startsWith("https://")) return false;
            for (String a : hosts) if (h.equals(a)) return true;
        } catch (Exception ignored) { }
        return false;
    }

    /** Only Google place identities accepted by the rest-place reader; never arbitrary page URLs. */
    private static boolean restMapsPlaceUrl(String value) {
        try {
            Uri u = Uri.parse(value);
            if (!"https".equals(u.getScheme()) || u.getUserInfo() != null || u.getPort() != -1) return false;
            String host = u.getHost(), path = u.getPath();
            if ("maps.app.goo.gl".equals(host)) return path != null && path.matches("/[A-Za-z0-9]+");
            if (!"www.google.com".equals(host) && !"maps.google.com".equals(host)) return false;
            String cid = u.getQueryParameter("cid"), id = u.getQueryParameter("query_place_id");
            return path != null && path.startsWith("/maps/place/") || cid != null && cid.matches("[0-9]+") || id != null && id.matches("[A-Za-z0-9_-]{10,200}");
        } catch (Exception ignored) { return false; }
    }

    private static final String[] LINK_HOSTS = {"maps.app.goo.gl", "goo.gl", "g.co", "maps.google.com", "www.google.com", "google.com"};

    /** Follows a shared Google Maps short link (maps.app.goo.gl/...) to the full directions URL. */
    private String resolveMapsLink(String url) throws Exception {
        String cur = url;
        for (int hop = 0; hop < 8; hop++) {
            if (!hostAllowed(cur, LINK_HOSTS)) throw new Exception("Not a Google Maps link");
            if (cur.contains("/maps/dir") || cur.contains("daddr=") || cur.contains("destination=")) return cur;
            HttpURLConnection c = (HttpURLConnection) new URL(cur).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(10000);
            c.setReadTimeout(15000);
            c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 16; Pixel 10 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36");
            int st = c.getResponseCode();
            if (st >= 300 && st < 400) {
                String loc = c.getHeaderField("Location");
                if (loc == null) break;
                cur = new URL(new URL(cur), loc).toString();
                continue;
            }
            String body = readAll(st >= 400 ? c.getErrorStream() : c.getInputStream());
            java.util.regex.Matcher m = java.util.regex.Pattern
                    .compile("https://(?:www\\.)?google\\.com/maps/dir/[^\"'\\s<>]+").matcher(body.replace("\\u003d", "=").replace("\\u0026", "&"));
            if (m.find()) return m.group().replace("&amp;", "&");
            break;
        }
        throw new Exception("Couldn't open that link. In Google Maps use Share \u2192 Copy, then paste it here.");
    }

    // EPA mileage, OpenStreetMap places, FHWA speed limits, ExxonMobil's station finder, the DOE station finder (EV chargers,
    // hydrogen), NHTSA (VIN decoding, recalls), and the weather and air along a route (Open-Meteo, the National Weather Service)
    private static final String[] JSON_HOSTS = {"www.fueleconomy.gov", "fueleconomy.gov", "nominatim.openstreetmap.org", "overpass-api.de", "geo.dot.gov", "www.exxon.com", "www.exxonmobilfuels.com",
            "developer.nlr.gov", "developer.nrel.gov", "vpic.nhtsa.dot.gov", "api.nhtsa.gov", "commons.wikimedia.org", "en.wikipedia.org",
            "api.open-meteo.com", "air-quality-api.open-meteo.com", "api.weather.gov", "services.arcgis.com",
            // EV networks' own published prices: IONNA's site list page, Blink's map service
            "www.ionna.com", "chargermap.blinknetwork.com", "apigw.blinknetwork.com",
            // Electric Era's drivers page reads this public site list (prices, ports, availability)
            "ocpi-http.app.electricera.tech",
            // Recreation.gov's public campground facts (season, closures, sites, availability) for rest-stop campgrounds
            "www.recreation.gov",
            // RV Parky's public map search (rest areas, truck stops, RV parks, overnight-parking stores)
            "www.rvparky.com"};

    // car pictures: NHTSA's vehicle photos, Wikimedia Commons photos (its thumbnails), Fuel API's (signed links that redirect to its CDN)
    private static final String[] PIC_HOSTS = {"static.nhtsa.gov", "upload.wikimedia.org", "thumb.wikimedia.org", "i.fuelapi.com"};

    // brand icons: Google's favicon service, or each brand's own site
    private static final String[] ICON_HOSTS = {"www.google.com", "icons.duckduckgo.com", "www.walmart.com", "www.murphyusa.com", "www.samsclub.com", "www.exxon.com", "www.mobil.com", "www.citgo.com"};

    private static class JsonHttpException extends Exception {
        final int status; final String retryAfter, reason;
        JsonHttpException(int status, String retryAfter, String reason) { super("HTTP " + status); this.status=status; this.retryAfter=retryAfter; this.reason=reason; }
    }
    private String getJson(String url) throws Exception {
        if (!hostAllowed(url, JSON_HOSTS)) throw new Exception("Host not allowed");
        url = keyVault().inUrl(url);
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(10000);
        // Overpass answers only once its query finishes (the query itself allows 60 s)
        c.setReadTimeout("overpass-api.de".equals(new URL(url).getHost()) ? 70000 : 20000);
        c.setRequestProperty("Accept", "application/json");
        // OpenStreetMap's usage policy asks apps to identify themselves
        c.setRequestProperty("User-Agent", userAgent());
        int st = c.getResponseCode();
        String retryAfter = c.getHeaderField("Retry-After");
        String body;
        if ("overpass-api.de".equals(new URL(url).getHost()) || "services.arcgis.com".equals(new URL(url).getHost())) {
            // Bound shared-service responses before allocating a huge JSON string in the WebView.
            InputStream in = st >= 400 ? c.getErrorStream() : c.getInputStream();
            if (in == null) { c.disconnect(); throw new Exception("HTTP " + st); }
            java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream();
            try {
                byte[] buf = new byte[16384]; int n;
                while ((n = in.read(buf)) != -1) {
                    if (bytes.size() + n > 1000000) throw new Exception("Area response too large; search a smaller area");
                    bytes.write(buf, 0, n);
                }
                body = bytes.toString("UTF-8");
            } finally { try { in.close(); } finally { c.disconnect(); } }
        } else { InputStream in=st >= 400 ? c.getErrorStream() : c.getInputStream(); body=in==null?"":readAll(in); }
        if (st >= 400) {
            String reason = "";
            if (new URL(url).getHost().endsWith("open-meteo.com")) try { reason = new JSONObject(body).optString("reason", ""); if (reason.length() > 300) reason=reason.substring(0,300); } catch (Exception ignored) { }
            throw new JsonHttpException(st,retryAfter,reason);
        }
        return body;
    }

    // --- road closures: the states' own lists (assets/web/roadfeeds.js, docs/ROAD_UPDATES.md) ---
    private static final String[] ROAD_HOSTS = {"511wi.gov", "kscars.kandrive.gov", "api.mdottraffic.com", "mn.carsprogram.org", "traveler.modot.org", "sd.cdn.iteris-atis.com",
            "511.idaho.gov", "api.dx.ne-compass.com", "oktraffic.org", "api.depot.fdot.gov", "in.carsprogram.org", "travelfiles.dot.nd.gov",
            "filter.ritis.org", "smartworkzones.njit.edu", "iowa-atms.cloud-q-free.com", "services.arcgis.com", "services2.arcgis.com",
            "cwwp2.dot.ca.gov", "api.drivetexas.org", "sdx-service.trihydro.com", "publicapi.ohgo.com", "data.cotrip.org", "az511.com", "511ga.org",
            "www.drivenc.gov", "data.511-atis-ttrip-prod.iteriscloud.com", "wzad-idot.illinois.gov", "nysdot.carsprogram.org",
            "www.udottraffic.utah.gov", "www.nvroads.com", "api.odot.state.or.us", "mdotridedata.state.mi.us", "atms.paturnpike.com",
            "tims2go.tollway.state.il.us", "api.massdot-swzm.com", "api.511.org", "developer.nps.gov",
            "layers.idrivearkansas.com", "services1.arcgis.com"};
    /** Which server each state key may go to, and no other. */
    private static final String[] ROAD_KEYS = {"txdot api.drivetexas.org", "wydot sdx-service.trihydro.com", "ohgo publicapi.ohgo.com", "cotrip data.cotrip.org", "ncdot www.drivenc.gov",
            "vdot data.511-atis-ttrip-prod.iteriscloud.com", "idot wzad-idot.illinois.gov", "nysdot nysdot.carsprogram.org",
            "odot-or api.odot.state.or.us", "mdot mdotridedata.state.mi.us", "paturnpike atms.paturnpike.com", "iltollway tims2go.tollway.state.il.us",
            "massdot api.massdot-swzm.com", "mtc511 api.511.org", "nps developer.nps.gov", "adot az511.com", "gdot 511ga.org",
            "udot www.udottraffic.utah.gov", "nvdot www.nvroads.com"};
    private static final int ROAD_MAX = 12000000;   // Los Angeles' list is 8.4 MB before compression

    /** One state's list. header: "Name: value" for a key that doesn't go in the address, or "". keyId: the state key that
     *  replaces @KEY@ (or @BASIC@) here, so the page never sees it. A redirect is refused, so a key never goes to another server. */
    private String getRoadList(String url, String header, String keyId) throws Exception {
        if (keyId != null && !keyId.isEmpty()) {
            if (!java.util.Arrays.asList(ROAD_KEYS).contains(keyId + " " + Uri.parse(url).getHost())) throw new Exception("Key not allowed here");
            String key = stateKey(keyId);
            if (key == null || key.trim().isEmpty()) throw new Exception("No key");
            key = key.trim().replaceAll("[\\r\\n]", "");
            url = url.replace("@KEY@", java.net.URLEncoder.encode(key, "UTF-8"));
            if (header != null) header = header.replace("@KEY@", key).replace("@BASIC@", android.util.Base64.encodeToString(key.getBytes("UTF-8"), android.util.Base64.NO_WRAP));
        }
        if (!hostAllowed(url, ROAD_HOSTS)) throw new Exception("Host not allowed");
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(8000); c.setReadTimeout(12000);
            c.setRequestProperty("Accept", "application/json");
            c.setRequestProperty("User-Agent", "Gasket (Android)");
            int colon = header == null ? -1 : header.indexOf(": ");
            if (colon > 0) {
                String name = header.substring(0, colon);
                if (!name.equals("Authorization") && !name.equals("api_key") && !name.equals("Ocp-Apim-Subscription-Key")) throw new Exception("Header not allowed");
                c.setRequestProperty(name, header.substring(colon + 2));
            }
            int st = c.getResponseCode();
            if (st != 200) throw new JsonHttpException(st, c.getHeaderField("Retry-After"), "");
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) {
                byte[] buf = new byte[32768]; int n;
                while ((n = in.read(buf)) != -1) { if (bytes.size() + n > ROAD_MAX) throw new Exception("List too large"); bytes.write(buf, 0, n); }
            }
            return bytes.toString("UTF-8");
        } finally { c.disconnect(); }
    }

    // --- Newer bridge lists, kept in files/roaddata (docs/ROAD_UPDATES.md, part 2) ---
    private static final String ROAD_DATA = "https://raw.githubusercontent.com/Emphasize5599/gasket/road-data/";
    private static final int ROAD_DATA_MAX = 4000000;

    private static String sha256(byte[] b) throws Exception {
        StringBuilder s = new StringBuilder();
        for (byte x : java.security.MessageDigest.getInstance("SHA-256").digest(b)) s.append(String.format(java.util.Locale.US, "%02x", x));
        return s.toString();
    }
    /** manifest.json, or one list that must have this checksum and size. stored: only from the phone, never the network. */
    private synchronized String getRoadData(String file, String sha, int size, boolean stored) throws Exception {
        boolean manifest = file.equals("manifest.json");
        if (!manifest && !(file.matches("[a-z]{2,12}-[0-9]{1,14}\\.json") && sha.matches("[0-9a-f]{64}") && size > 0 && size <= ROAD_DATA_MAX)) throw new Exception("Not a list");
        File dir = new File(getFilesDir(), "roaddata"), at = new File(dir, file);
        if (!manifest && at.length() == size) {
            byte[] b = new byte[size];
            try (java.io.DataInputStream in = new java.io.DataInputStream(new java.io.FileInputStream(at))) { in.readFully(b); }
            if (sha256(b).equals(sha)) return new String(b, "UTF-8");
        }
        if (stored) throw new Exception("Not on the phone, or changed");
        HttpURLConnection c = (HttpURLConnection) new URL(ROAD_DATA + file).openConnection();
        try {
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(8000); c.setReadTimeout(15000);
            c.setRequestProperty("User-Agent", "Gasket (Android)");
            if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
            java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) {
                byte[] buf = new byte[65536]; int n;
                while ((n = in.read(buf)) != -1) { if (bytes.size() + n > (manifest ? 1000000 : size)) throw new Exception("Larger than it should be"); bytes.write(buf, 0, n); }
            }
            byte[] b = bytes.toByteArray();
            if (manifest) return new String(b, "UTF-8");
            if (b.length != size || !sha256(b).equals(sha)) throw new Exception("The checksum is wrong");
            if (!dir.isDirectory()) dir.mkdirs();
            File part = new File(dir, file + ".part");
            try (java.io.FileOutputStream out = new java.io.FileOutputStream(part)) { out.write(b); }
            if (!part.renameTo(at)) throw new Exception("Could not be saved");
            String kind = file.substring(0, file.indexOf('-') + 1);      // the version before this one isn't needed any more
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) if (f.getName().startsWith(kind) && !f.getName().equals(file)) f.delete();
            return new String(b, "UTF-8");
        } finally { c.disconnect(); }
    }

    // --- 0.0.612: the EPA's full vehicle list (vehicles.csv) from the Internet Archive, kept in files/epa ---
    private static final String EPA_ZIP = "https://www.fueleconomy.gov/feg/epadata/vehicles.csv.zip";
    private static final String EPA_KNOWN_SNAPSHOT = "20261129155802";   // checked 2026-12-16: 2.2 MB, 50,744 vehicles
    private static final Object EPA_LOCK = new Object();
    private static EpaArchive epaArchiveList;

    private File epaDir() { File d = new File(getFilesDir(), "epa"); if (!d.isDirectory()) d.mkdirs(); return d; }
    private String epaArchiveStamp() { try (InputStream in = new java.io.FileInputStream(new File(epaDir(), "snapshot.txt"))) { return readAll(in).trim(); } catch (Exception e) { return ""; } }

    // garage/epa-offline: the list is downloaded only when you say so (Settings → Data downloads, or the popup when the
    // EPA's site is down); a request without it answers not_downloaded.
    private EpaArchive loadEpaArchive() throws Exception {
        synchronized (EPA_LOCK) {
            if (epaArchiveList != null) return epaArchiveList;
            File csv = new File(epaDir(), EpaArchive.ENTRY);
            if (!csv.isFile()) throw new Exception("not_downloaded");
            epaArchiveList = new EpaArchive(csv);
            return epaArchiveList;
        }
    }

    /** Downloads the list as the Internet Archive saved it at ts (14 digits; "" = the newest good copy) and replaces the old one. */
    private JSONObject downloadEpaList(String want) throws Exception {
        synchronized (EPA_LOCK) {
            String ts = want != null && want.matches("\\d{14}") ? want : epaSnapshot();
            File csv = new File(epaDir(), EpaArchive.ENTRY);
            long zipBytes;
            HttpURLConnection c = (HttpURLConnection) new URL("https://web.archive.org/web/" + ts + "id_/" + EPA_ZIP).openConnection();
            c.setConnectTimeout(15000); c.setReadTimeout(60000); c.setRequestProperty("User-Agent", userAgent());
            try {
                int st = c.getResponseCode();
                if (st != 200) throw new Exception("the Internet Archive answered HTTP " + st);
                String host = c.getURL().getHost();
                if (!"web.archive.org".equals(host)) throw new Exception("the Internet Archive sent Gasket elsewhere");
                zipBytes = c.getContentLength();
                try (InputStream in = c.getInputStream()) { EpaArchive.unzipCsv(in, csv); }
            } finally { c.disconnect(); }
            epaArchiveList = new EpaArchive(csv);
            writeSmall(new File(epaDir(), "snapshot.txt"), ts);
            JSONObject meta = new JSONObject();
            meta.put("zipBytes", zipBytes); meta.put("vehicles", epaArchiveList.size()); meta.put("at", System.currentTimeMillis());
            writeSmall(new File(epaDir(), "meta.json"), meta.toString());
            return epaListStatus();
        }
    }
    private void writeSmall(File f, String text) throws Exception { try (java.io.FileOutputStream o = new java.io.FileOutputStream(f)) { o.write(text.getBytes("UTF-8")); } }

    /** {downloaded, archived (14-digit snapshot), bytes on the phone, zipBytes, vehicles, at (download time)}. */
    private JSONObject epaListStatus() {
        JSONObject o = new JSONObject();
        try {
            File csv = new File(epaDir(), EpaArchive.ENTRY);
            o.put("downloaded", csv.isFile());
            if (csv.isFile()) {
                o.put("archived", epaArchiveStamp()); o.put("bytes", csv.length());
                try (InputStream in = new java.io.FileInputStream(new File(epaDir(), "meta.json"))) {
                    JSONObject m = new JSONObject(readAll(in));
                    o.put("zipBytes", m.optLong("zipBytes", -1)); o.put("vehicles", m.optInt("vehicles", 0)); o.put("at", m.optLong("at", 0));
                } catch (Exception ignored) { }
            }
        } catch (Exception ignored) { }
        return o;
    }

    private boolean deleteEpaList() {
        synchronized (EPA_LOCK) {
            epaArchiveList = null;
            boolean ok = true;
            for (String n : new String[] { EpaArchive.ENTRY, EpaArchive.ENTRY + ".part", "snapshot.txt", "meta.json" }) { File f = new File(epaDir(), n); if (f.exists() && !f.delete()) ok = false; }
            return ok;
        }
    }

    /** The newest good saved copy the Internet Archive reports, else the one checked when this was written. */
    private String epaSnapshot() { String ts = epaNewest(); return ts.isEmpty() ? EPA_KNOWN_SNAPSHOT : ts; }
    /** The Internet Archive's newest good copy of vehicles.csv.zip (14 digits), or "" when it can't say. */
    private String epaNewest() {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL("https://archive.org/wayback/available?url=" + java.net.URLEncoder.encode("www.fueleconomy.gov/feg/epadata/vehicles.csv.zip", "UTF-8")).openConnection();
            c.setConnectTimeout(10000); c.setReadTimeout(20000); c.setRequestProperty("Accept", "application/json"); c.setRequestProperty("User-Agent", userAgent());
            if (c.getResponseCode() != 200) return "";
            JSONObject s = new JSONObject(readAll(c.getInputStream())).optJSONObject("archived_snapshots");
            JSONObject x = s == null ? null : s.optJSONObject("closest");
            String ts = x == null ? "" : x.optString("timestamp", "");
            return x != null && x.optBoolean("available") && "200".equals(x.optString("status")) && ts.matches("\\d{14}") ? ts : "";
        } catch (Exception e) { return ""; } finally { if (c != null) c.disconnect(); }
    }

    /** gmapSnap's answer, on any thread (assets/web/gsnap.js GSnap.done). */
    private void snapReply(int id, String url, boolean partial, String error) {
        JSONObject o = new JSONObject();
        try {
            if (url != null) { o.put("url", url); if (partial) o.put("partial", true); }
            else o.put("error", error == null ? "no picture" : error);
        } catch (Exception ignored) { }
        js("window.GSnap&&GSnap.done(" + id + "," + o + ")");
    }

    private ServerKeys keyVault;
    private synchronized ServerKeys keyVault() { if (keyVault == null) keyVault = new ServerKeys(this); return keyVault; }
    /** A road closure list's key from the companion, or null. Only those ids: no other key can go to a road list. nysdot is "user:password". */
    private String stateKey(String id) { String v = ServerKeys.ROADS.contains(id) ? keyVault().get(id) : ""; return v.isEmpty() ? null : v; }
    private void companionReply(final int reqId, final JSONObject o) {
        js("window.onCompanionHttp&&onCompanionHttp(" + reqId + "," + o.toString() + ")");
    }

    private void reply(final int reqId, final JSONObject o) {
        js("window.onNativeResult&&onNativeResult(" + reqId + "," + o.toString() + ")");
    }

    private void handleShare(Intent i) {
        if (i == null) return;
        // A shared trip file (.gasket, 0.0.626): opened from Files / email (VIEW) or sent to Gasket (SEND with a stream).
        Uri file = null;
        if (Intent.ACTION_VIEW.equals(i.getAction())) file = i.getData();
        else if (Intent.ACTION_SEND.equals(i.getAction())) { try { file = (Uri) i.getParcelableExtra(Intent.EXTRA_STREAM); } catch (Exception ignored) { } }
        if (file != null && ("content".equals(file.getScheme()) || "file".equals(file.getScheme()))) {
            if (i.getBooleanExtra("gasketFileRead", false)) return;   // the same intent again after the page restarts
            i.putExtra("gasketFileRead", true); readSharedFile(file); return;
        }
        if (!Intent.ACTION_SEND.equals(i.getAction())) return;
        String t = i.getStringExtra(Intent.EXTRA_TEXT);
        if (t == null) return;
        final String call = "window.onSharedText?onSharedText(" + q(t) + "):(window.__pendingShare=" + q(t) + ")";
        if (pageReady) js(call); else pendingShare = call;
    }

    static final int SHARED_FILE_MAX = 5 * 1024 * 1024;
    /** Reads a shared file off the main thread and hands it to the page as base64: window.onSharedFile(name, b64). */
    private void readSharedFile(final Uri u) {
        new Thread(new Runnable() {
            public void run() {
                String name = "";
                String call;
                try {
                    android.database.Cursor c = getContentResolver().query(u, new String[]{android.provider.OpenableColumns.DISPLAY_NAME}, null, null, null);
                    if (c != null) { try { if (c.moveToFirst() && !c.isNull(0)) name = c.getString(0); } finally { c.close(); } }
                } catch (Exception ignored) { }
                if (name == null || name.isEmpty()) name = String.valueOf(u.getLastPathSegment());
                try {
                    InputStream in = getContentResolver().openInputStream(u);
                    if (in == null) throw new Exception("couldn't open the file");
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    byte[] buf = new byte[16384];
                    int n;
                    try { while ((n = in.read(buf)) > 0) { out.write(buf, 0, n); if (out.size() > SHARED_FILE_MAX) throw new Exception("the file is too large for a Gasket trip"); } }
                    finally { in.close(); }
                    String b64 = android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP);
                    call = "window.onSharedFile?onSharedFile(" + q(name) + "," + q(b64) + "):(window.__pendingFile=[" + q(name) + "," + q(b64) + "])";
                } catch (Exception e) {
                    call = "window.toast&&toast(" + q("Couldn't open that file: " + e.getMessage()) + ")";
                }
                final String js = call;
                main.post(new Runnable() { public void run() { if (pageReady) js(js); else pendingShare = js; } });
            }
        }).start();
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        handleShare(i);
        handleQueueIntent(i);
    }

    private static final int PICK_FILE = 4711, RESTORE_FILE = 4712, PICK_IMAGE = 4713, EXPORT_DATA = 4714;
    private int exportDataReq = -1;
    private String exportDataText;
    private int pickReq = -1, restoreReq = -1, imagePickReq = -1;

    // ---------------- full backup / restore (moving to a new install) ----------------
    // Everything the app keeps: every preference (settings incl. API keys, the map's last results, this month's lookup
    // counts), every saved answer and trip in files/kv/, and the debug log. Streamed, so big caches never sit in the WebView.
    private static final String[] BACKUP_FILES = {"debug-log.json"};
    private static final String COUNTER = "^[a-z]*calls_\\d{4}-\\d{2}$";

    private synchronized JSONObject writeBackup(String name) throws Exception {
        migrateCarPictures();
        File[] unmoved = new File(getCacheDir(), "kv/carpics").listFiles();
        if (unmoved != null) for (File f : unmoved) if (f.isFile() && f.getName().matches("[a-f0-9]{40}"))
            throw new Exception("Could not preserve all car pictures. Free some app storage and retry the backup.");
        android.content.ContentValues v = new android.content.ContentValues();
        v.put("_display_name", name.replaceAll("[^A-Za-z0-9._ -]", "_"));
        v.put("mime_type", name.endsWith(".gz") ? "application/gzip" : "application/json");
        v.put("relative_path", "Download/Gasket");
        Uri uri = getContentResolver().insert(Uri.parse("content://media/external/downloads"), v);
        if (uri == null) throw new Exception("couldn't create the file");
        OutputStream os = getContentResolver().openOutputStream(uri);
        if (name.endsWith(".gz")) os = BackupIO.compress(os);
        android.util.JsonWriter w = new android.util.JsonWriter(new java.io.BufferedWriter(new java.io.OutputStreamWriter(os, "UTF-8"), 65536));
        int nPrefs = 0, nKv = 0;
        w.beginObject();
        w.name("fullBackup").value(1);
        w.name("fromPackage").value(getPackageName());
        String ver = "?"; try { ver = getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception ignored) { }
        w.name("appVersion").value(ver);
        w.name("created").value(System.currentTimeMillis());
        w.name("prefs").beginObject();
        for (Map.Entry<String, ?> e : prefs().getAll().entrySet()) {
            Object x = e.getValue(); if (x == null) continue;
            w.name(e.getKey()).beginObject();
            if (x instanceof Integer) { w.name("t").value("i"); w.name("v").value((Integer) x); }
            else if (x instanceof Long) { w.name("t").value("l"); w.name("v").value((Long) x); }
            else if (x instanceof Boolean) { w.name("t").value("b"); w.name("v").value((Boolean) x); }
            else if (x instanceof Float) { w.name("t").value("f"); w.name("v").value(((Float) x).doubleValue()); }
            else { w.name("t").value("s"); w.name("v").value(String.valueOf(x)); }
            w.endObject(); nPrefs++;
        }
        w.endObject();
        w.name("kv").beginObject();
        File[] nss = new File(getFilesDir(), "kv").listFiles();
        if (nss != null) for (File ns : nss) {
            if (!ns.isDirectory()) continue;
            w.name(ns.getName()).beginObject();
            File[] fs = ns.listFiles();
            if (fs != null) for (File f : fs) { if (!f.isFile() || f.getName().startsWith(".kv-")) continue; w.name(f.getName()).value(readAll(new java.io.FileInputStream(f))); nKv++; }
            w.endObject();
        }
        w.endObject();
        w.name("files").beginObject();
        for (String fn : BACKUP_FILES) {
            File f = new File(getFilesDir(), fn);
            if (f.isFile()) w.name(fn).value(readAll(new java.io.FileInputStream(f)));
        }
        w.endObject();
        w.endObject();
        w.close();
        JSONObject o = new JSONObject();
        o.put("path", "Downloads/Gasket/" + name); o.put("prefs", nPrefs); o.put("kv", nKv);
        return o;
    }

    /**
     * Replace this install's data with a backup. Backups from Fuel+ Map (fromPackage com.ben.gasmap) restore as-is:
     * same format, same files/kv/<namespace>/<sha1> layout. Lookup counts never go down: for each month the higher of the backup's
     * and this install's count is kept, so a restore can't hand you a fresh monthly cap.
     */
    private JSONObject readBackup(Uri uri) throws Exception {
        android.util.JsonReader r = new android.util.JsonReader(new java.io.BufferedReader(new java.io.InputStreamReader(BackupIO.open(getContentResolver().openInputStream(uri)), "UTF-8"), 65536));
        SharedPreferences p = prefs();
        Map<String, Object> before = new HashMap<String, Object>(p.getAll());
        java.util.Set<String> set = new java.util.HashSet<String>();
        SharedPreferences.Editor ed = null;
        boolean ok = false; int nPrefs = 0, nKv = 0; String from = "";
        r.beginObject();
        while (r.hasNext()) {
            String k = r.nextName();
            if ("fullBackup".equals(k)) { ok = r.nextInt() == 1; }
            else if ("fromPackage".equals(k)) { from = r.nextString(); }
            else if ("prefs".equals(k)) {
                if (!ok) throw new Exception("That isn't a full backup file.");
                ed = p.edit(); ed.clear();
                r.beginObject();
                while (r.hasNext()) {
                    String key = r.nextName(), t = "s", sv = null;
                    r.beginObject();
                    while (r.hasNext()) {
                        String f = r.nextName();
                        if ("t".equals(f)) t = r.nextString();
                        else if ("v".equals(f)) sv = r.peek() == android.util.JsonToken.BOOLEAN ? String.valueOf(r.nextBoolean()) : r.nextString();
                        else r.skipValue();
                    }
                    r.endObject();
                    if (sv == null) continue;
                    if ("i".equals(t)) {
                        int iv = (int) Double.parseDouble(sv);
                        if (key.matches(COUNTER) && before.get(key) instanceof Integer) iv = Math.max(iv, (Integer) before.get(key));
                        ed.putInt(key, iv);
                    }
                    else if ("l".equals(t)) ed.putLong(key, (long) Double.parseDouble(sv));
                    else if ("b".equals(t)) ed.putBoolean(key, Boolean.parseBoolean(sv));
                    else if ("f".equals(t)) ed.putFloat(key, (float) Double.parseDouble(sv));
                    else ed.putString(key, sv);
                    set.add(key); nPrefs++;
                }
                r.endObject();
                for (Map.Entry<String, Object> e : before.entrySet())       // counts the backup doesn't have stay as they are
                    if (!set.contains(e.getKey()) && e.getKey().matches(COUNTER) && e.getValue() instanceof Integer) ed.putInt(e.getKey(), (Integer) e.getValue());
            }
            else if ("kv".equals(k)) {
                if (!ok) throw new Exception("That isn't a full backup file.");
                File root = new File(getFilesDir(), "kv");
                r.beginObject();
                while (r.hasNext()) {
                    String ns = r.nextName().replaceAll("[^a-z0-9_-]", "_");
                    File dir = new File(root, ns);
                    if (!dir.exists()) dir.mkdirs();
                    File[] old = dir.listFiles(); if (old != null) for (File f : old) f.delete();
                    r.beginObject();
                    while (r.hasNext()) {
                        String fn = r.nextName().replaceAll("[^a-f0-9]", ""), body = r.nextString();
                        if (fn.isEmpty()) continue;
                        java.io.FileOutputStream o = new java.io.FileOutputStream(new File(dir, fn));
                        o.write(body.getBytes("UTF-8")); o.close(); nKv++;
                    }
                    r.endObject();
                }
                r.endObject();
            }
            else if ("files".equals(k)) {
                r.beginObject();
                while (r.hasNext()) {
                    String fn = r.nextName(), body = r.nextString();
                    if (java.util.Arrays.asList(BACKUP_FILES).contains(fn)) {
                        java.io.FileOutputStream o = openFileOutput(fn, MODE_PRIVATE);
                        o.write(body.getBytes("UTF-8")); o.close();
                    }
                }
                r.endObject();
            }
            else r.skipValue();
        }
        r.endObject(); r.close();
        if (!ok || ed == null) throw new Exception("That isn't a full backup file.");
        ed.commit();
        JSONObject o = new JSONObject();
        o.put("prefs", nPrefs); o.put("kv", nKv); o.put("from", from);
        return o;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == EXPORT_DATA && exportDataReq >= 0) {
            final int id = exportDataReq;
            final String contents = exportDataText;
            exportDataReq = -1;
            exportDataText = null;
            final Uri destination = result == RESULT_OK && data != null ? data.getData() : null;
            new Thread(() -> {
                JSONObject response = new JSONObject();
                try {
                    if (destination == null) response.put("cancelled", true);
                    else {
                        try (java.io.OutputStream out = getContentResolver().openOutputStream(destination, "wt")) {
                            if (out == null) throw new java.io.IOException("Could not open the selected document");
                            out.write(contents.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                        }
                        response.put("saved", true);
                    }
                } catch (Exception e) {
                    try { response.put("error", "Could not write the export"); } catch (Exception ignored) { }
                }
                reply(id, response);
            }).start();
            return;
        }
        if (request == RESTORE_FILE && restoreReq >= 0) {
            final int rq = restoreReq; restoreReq = -1;
            final Uri ru = result == RESULT_OK && data != null ? data.getData() : null;
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o;
                    try { if (ru == null) { o = new JSONObject(); o.put("cancelled", true); } else o = readBackup(ru); }
                    catch (Exception e) { o = new JSONObject(); try { o.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                    reply(rq, o);
                }
            }).start();
            return;
        }
        if (request == PICK_IMAGE && imagePickReq >= 0) {
            final int rq = imagePickReq; imagePickReq = -1;
            final Uri imageUri = result == RESULT_OK && data != null ? data.getData() : null;
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o = new JSONObject();
                    try {
                        if (imageUri == null) o.put("cancelled", true);
                        else {
                            InputStream is = getContentResolver().openInputStream(imageUri);
                            ByteArrayOutputStream raw = new ByteArrayOutputStream();
                            byte[] buf = new byte[8192]; int n, total = 0;
                            while ((n = is.read(buf)) > 0) {
                                total += n;
                                if (total > 20 * 1024 * 1024) throw new Exception("Image file is too big (20 MB maximum)");
                                raw.write(buf, 0, n);
                            }
                            is.close();
                            byte[] bytes = raw.toByteArray();
                            android.graphics.BitmapFactory.Options bounds = new android.graphics.BitmapFactory.Options();
                            bounds.inJustDecodeBounds = true;
                            android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
                            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw new Exception("That file is not a readable image");
                            int sample = 1;
                            while (Math.max(bounds.outWidth / sample, bounds.outHeight / sample) > 1024) sample *= 2;
                            android.graphics.BitmapFactory.Options opts = new android.graphics.BitmapFactory.Options();
                            opts.inSampleSize = sample;
                            android.graphics.Bitmap bm = android.graphics.BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
                            if (bm == null) throw new Exception("Could not decode that image");
                            ByteArrayOutputStream compressed = new ByteArrayOutputStream();
                            bm.compress(android.graphics.Bitmap.CompressFormat.WEBP, 84, compressed);
                            bm.recycle();
                            o.put("dataUrl", "data:image/webp;base64," + android.util.Base64.encodeToString(compressed.toByteArray(), android.util.Base64.NO_WRAP));
                        }
                    } catch (Exception e) { try { o.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                    reply(rq, o);
                }
            }).start();
            return;
        }
        if (request != PICK_FILE || pickReq < 0) return;
        final int reqId = pickReq; pickReq = -1;
        final Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        new Thread(new Runnable() {
            public void run() {
                JSONObject o = new JSONObject();
                try {
                    if (uri == null) o.put("cancelled", true);
                    else {
                        InputStream is = getContentResolver().openInputStream(uri);
                        ByteArrayOutputStream bo = new ByteArrayOutputStream();
                        byte[] buf = new byte[8192]; int n, total = 0;
                        while ((n = is.read(buf)) > 0) { total += n; if (total > 20 * 1024 * 1024) throw new Exception("File is too big"); bo.write(buf, 0, n); }
                        is.close();
                        o.put("body", bo.toString("UTF-8"));
                    }
                } catch (Exception e) { try { o.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                reply(reqId, o);
            }
        }).start();
    }

    public class Bridge {
        /** Google build (0.0.582): the page's main map uses Google's native map underneath (assets/web/gmap.js). */
        @JavascriptInterface public boolean gmapAvailable() { return mapHost != null; }
        @JavascriptInterface public String gmapStatus() { return MapHost.Factory.status; }
        @JavascriptInterface public void gmapShow(final boolean on) {
            main.post(new Runnable() { public void run() {
                if (mapHost == null || web == null) return;
                mapHost.view().setVisibility(on ? View.VISIBLE : View.INVISIBLE);
                web.setBackgroundColor(on ? Color.TRANSPARENT : (isDark() ? Color.rgb(16, 18, 22) : Color.rgb(242, 243, 245)));
            } });
        }
        /** Called on every frame of a pan or zoom: only the newest position is drawn. */
        @JavascriptInterface public void gmapCamera(double lat, double lng, double zoom, int ms) {
            if (mapHost == null || !Double.isFinite(lat) || !Double.isFinite(lng) || !Double.isFinite(zoom)) return;
            synchronized (camLock) {
                camLat = Math.max(-85.05112878, Math.min(85.05112878, lat)); camLng = lng; camZoom = (float) zoom; camMs = Math.max(0, Math.min(1000, ms));
                if (camPosted) return;
                camPosted = true;
            }
            main.post(camRun);
        }
        @JavascriptInterface public void gmapPadding(final int left, final int top, final int right, final int bottom) {
            main.post(new Runnable() { public void run() {
                if (mapHost == null) return;
                float d = getResources().getDisplayMetrics().density;
                mapHost.padding(Math.round(Math.max(0, left) * d), Math.round(Math.max(0, top) * d), Math.round(Math.max(0, right) * d), Math.round(Math.max(0, bottom) * d));
            } });
        }
        @JavascriptInterface public void gmapDark(final boolean dark) {
            main.post(new Runnable() { public void run() { if (mapHost != null) mapHost.dark(dark); } });
        }
        /** 0.0.589: the map is moving (true) or has stopped (false): ask for the screen's top refresh rate meanwhile. */
        @JavascriptInterface public void gmapMotion(final boolean on) {
            main.post(new Runnable() { public void run() { pageMotion = on; setFastRefresh(pageMotion || nativeMotion); } });
        }
        /** 0.0.593: the touch that just went down is on the map (not on the page's controls, not drawing): if it turns
         *  into a drag or pinch, Google's map takes it (onWebTouch). Same clock as MotionEvent times. */
        @JavascriptInterface public boolean gmapGrab() {
            if (mapHost == null) return false;
            mapGrabAt = android.os.SystemClock.uptimeMillis();
            return true;
        }
        /** The screen's refresh rate now, its fastest mode, and whether Gasket is asking for it (debug log). */
        @JavascriptInterface public String gmapRefresh() {
            JSONObject o = new JSONObject();
            try {
                android.view.Display d = getDisplay();
                float max = 0f;
                if (d != null) for (android.view.Display.Mode m : d.getSupportedModes()) max = Math.max(max, m.getRefreshRate());
                o.put("hz", d == null ? 0 : Math.round(d.getRefreshRate()));
                o.put("maxHz", Math.round(max));
                o.put("asked", fastRefresh ? Math.round(fastHz) : 0);
                android.os.PowerManager pm = (android.os.PowerManager) getSystemService(POWER_SERVICE);
                if (pm != null) o.put("batterySaver", pm.isPowerSaveMode());
            } catch (Exception ignored) { }
            return o.toString();
        }
        /** 0.0.587: changes to the map's labels, dots and lines drawn natively (assets/web/gmirror.js). Parsed and
         *  decoded here on the bridge thread, then applied on the main thread in the order they came. */
        @JavascriptInterface public void gmapOverlay(final String json) {
            final MapHost h = mapHost;
            if (h == null || json == null || json.length() > 32_000_000) return;
            final Object prepared;
            try { prepared = h.prepareOverlay(json); }
            catch (Throwable e) { android.util.Log.w("Gasket", "Map overlay message refused", e); return; }
            main.post(new Runnable() { public void run() { if (mapHost == h) h.applyOverlay(prepared); } });
        }
        /** Google build: a picture of Google's map for one of the page's small maps (assets/web/gsnap.js). x, y, w, h
         *  are the small map's CSS px in the page; the answer is GSnap.done(id, {url, partial} | {error}). */
        @JavascriptInterface public void gmapSnap(final int id, final double lat, final double lng, final double zoom, final double x, final double y,
                                                  final double w, final double h, final String type, final boolean dark) {
            if (mapHost == null) { snapReply(id, null, false, "no Google map"); return; }
            if (!Double.isFinite(lat) || !Double.isFinite(lng) || !Double.isFinite(zoom) || !Double.isFinite(x) || !Double.isFinite(y)
                    || !(w >= 8) || !(h >= 8) || Math.abs(lat) > 85.06 || Math.abs(lng) > 180 || zoom < 0 || zoom > 22) { snapReply(id, null, false, "bad picture request"); return; }
            main.post(new Runnable() { public void run() {
                MapHost host = mapHost;
                if (host == null || web == null) { snapReply(id, null, false, "no Google map"); return; }
                float d = getResources().getDisplayMetrics().density;
                int pw = Math.round((float) w * d), ph = Math.round((float) h * d);
                if (pw > 2048 || ph > 2048) { snapReply(id, null, false, "picture too large"); return; }
                host.snapshot(id, lat, lng, (float) zoom, Math.round(web.getX() + (float) x * d), Math.round(web.getY() + (float) y * d), pw, ph,
                        "satellite".equals(type), dark, (url, partial, error) -> snapReply(id, url, partial, error));
            } });
        }
        @JavascriptInterface public void gmapSnapDrop(final int id) {
            main.post(new Runnable() { public void run() { if (mapHost != null) mapHost.dropSnapshot(id); } });
        }
        /** Fixed public imagery endpoints; bounded transient thumbnail, no WebViews, keys or cookies. */
        @JavascriptInterface public void restImagery(final int reqId, final String kind, final double lat, final double lng) {
            if ((!"street".equals(kind) && !"aerial".equals(kind)) || !Double.isFinite(lat) || !Double.isFinite(lng) || Math.abs(lat)>85.05112878 || Math.abs(lng)>180) {
                JSONObject e=new JSONObject();try{e.put("error","Invalid imagery request");}catch(Exception ignored){}reply(reqId,e);return;
            }
            imageryRequests.execute(new Runnable(){public void run(){
                JSONObject out=new JSONObject();HttpURLConnection c=null;
                try{
                    boolean aerial="aerial".equals(kind);int n=1<<17;
                    int x=Math.min(n-1,(int)Math.floor((lng+180)/360*n));
                    double rad=Math.toRadians(lat);int y=Math.max(0,Math.min(n-1,(int)Math.floor((1-Math.log(Math.tan(rad)+1/Math.cos(rad))/Math.PI)/2*n)));
                    String endpoint=aerial?"https://mt1.google.com/vt/lyrs=s&x="+x+"&y="+y+"&z=17":"https://maps.googleapis.com/$rpc/google.internal.maps.mapsjs.v1.MapsJsInternalService/SingleImageSearch";
                    c=(HttpURLConnection)new URL(endpoint).openConnection();c.setConnectTimeout(8000);c.setReadTimeout(12000);c.setInstanceFollowRedirects(false);
                    c.setRequestProperty("User-Agent","Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36");
                    if(!aerial){
                        c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json+protobuf");
                        String payload="[[\"apiv3\",null,null,null,\"US\"],[[null,null,"+lat+","+lng+"],50],[null,[\"en\",\"US\"],null,null,null,null,null,null,[2],null,[[[2,true,2]]]],[[1,2,3,4,6,8]]]";
                        try(OutputStream stream=c.getOutputStream()){stream.write(payload.getBytes("UTF-8"));}
                    }
                    int status=c.getResponseCode();out.put("status",status);String retry=c.getHeaderField("Retry-After");if(retry!=null)out.put("retryAfter",retry);
                    if(aerial&&(status==404||status==204))out.put("available",false);
                    else if(status!=200)out.put("error","Imagery HTTP "+status);
                    else if(aerial){
                        if(c.getContentType()==null||!c.getContentType().toLowerCase(Locale.US).startsWith("image/"))throw new Exception("Image response missing");
                        byte[] bytes;try(InputStream in=ChargerInventory.bounded(c.getInputStream(),1000000);ByteArrayOutputStream bo=new ByteArrayOutputStream()){byte[] b=new byte[8192];int count;while((count=in.read(b))!=-1)bo.write(b,0,count);bytes=bo.toByteArray();}
                        android.graphics.BitmapFactory.Options bounds=new android.graphics.BitmapFactory.Options();bounds.inJustDecodeBounds=true;android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.length,bounds);
                        if(bounds.outWidth!=256||bounds.outHeight!=256)throw new Exception("Unexpected satellite tile");
                        if(!"image/jpeg".equals(bounds.outMimeType)&&!"image/png".equals(bounds.outMimeType))throw new Exception("Unsupported satellite image format");
                        android.graphics.Bitmap bitmap=android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.length);
                        if(bitmap==null)throw new Exception("Satellite tile could not be decoded");
                        try{int first=bitmap.getPixel(0,0);boolean varied=false;for(int a=0;a<256&&!varied;a+=8)for(int b=0;b<256;b+=8)if(bitmap.getPixel(a,b)!=first){varied=true;break;}if(!varied)throw new Exception("Satellite detail unavailable");}finally{bitmap.recycle();}
                        out.put("available",true);out.put("thumbnail","data:"+bounds.outMimeType+";base64,"+android.util.Base64.encodeToString(bytes,android.util.Base64.NO_WRAP));
                    }else{try(InputStream in=ChargerInventory.bounded(c.getInputStream(),1000000)){out.put("body",readAll(in));}}
                }catch(Exception e){try{out.put("error","Imagery check failed: "+e.getClass().getSimpleName());}catch(Exception ignored){}}
                finally{if(c!=null)c.disconnect();}reply(reqId,out);
            }});
        }
        /** Public anonymous website protocol: fixed endpoint, bounded response, at most50 readers (RAM default/user cap enforced by JS queue).
         * No cookies, credentials, API key or app-client token are extracted or copied. */
        @JavascriptInterface public void fetchGoogleTraffic(final int reqId, final String pb) {
            if (pb == null || pb.length() > 5000 || !pb.matches("[A-Za-z0-9!.,_%-]+") || !pb.contains("!19m3!1e0!2e2!3j")) {
                JSONObject e = new JSONObject(); try { e.put("error", "Invalid traffic request"); } catch (Exception ignored) { } reply(reqId, e); return;
            }
            trafficRequests.execute(new Runnable() { public void run() {
                JSONObject out = new JSONObject(); HttpURLConnection c = null; boolean reusable = false;
                try {
                    String url = "https://www.google.com/maps/preview/directions?hl=en&gl=us&pb=" + java.net.URLEncoder.encode(pb, "UTF-8");
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(10000); c.setReadTimeout(25000); c.setInstanceFollowRedirects(false);
                    c.setRequestProperty("User-Agent", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36");
                    c.setRequestProperty("Accept-Encoding", "gzip");
                    int status = c.getResponseCode(); String location = c.getHeaderField("Location");
                    InputStream raw = status >= 400 ? c.getErrorStream() : c.getInputStream();
                    String body = "";
                    if (raw != null) { if ("gzip".equalsIgnoreCase(c.getContentEncoding())) raw = new java.util.zip.GZIPInputStream(raw);
                        try (InputStream in = ChargerInventory.bounded(raw, 6000000)) { body = readAll(in); }
                    }
                    reusable = true; // fully read and closed: Android keeps the connection for the next read
                    String lower = body.substring(0, Math.min(body.length(), 16000)).toLowerCase(java.util.Locale.US);
                    if (status == 429 || status == 403 || (location != null && location.contains("/sorry/")) || lower.contains("unusual traffic") || lower.contains("g-recaptcha")) {
                        out.put("blocked", true);
                        final String check = location != null && location.startsWith("https://www.google.com/") ? location : "https://www.google.com/maps";
                        main.post(new Runnable() { public void run() { SiteWorker w = ensureWorker("traffic"); if (w != null) w.verificationUrl = check; } });
                    } else if (status != 200) out.put("error", "Google traffic HTTP " + status);
                    else if (!body.startsWith(")]}'") && !body.startsWith("[")) out.put("error", "Google traffic did not return route data");
                    else out.put("body", body);
                } catch (Exception e) { try { out.put("error", "Google traffic request failed: " + e.getClass().getSimpleName()); } catch (Exception ignored) { } }
                finally { if (c != null && !reusable) c.disconnect(); }
                reply(reqId, out);
            } });
        }
        /** Home companion at a Tailscale IP over plain http (companion.js sends only those here). The WebView can't: Android
         * allows cleartext per host name only. Sent only when the phone's active network is a VPN carrying a Tailscale
         * address, with the socket bound to that network, so the request travels inside Tailscale's encrypted tunnel;
         * otherwise refused (code novpn) and nothing is sent. Every other host stays https (or ts.net) in the WebView. */
        @JavascriptInterface public void companionHttp(final int reqId, final String method, final String url, final String token, final String body, final int timeoutMs) {
            companionRequests.execute(new Runnable() { public void run() {
                JSONObject out = new JSONObject(); java.net.Socket s = null;
                try {
                    final CompanionHttp.Target t;
                    try { t = CompanionHttp.target(method, url); if (t.path.endsWith("/v1/keys")) throw new IllegalArgumentException("Not a companion request"); }
                    catch (IllegalArgumentException e) { out.put("error", e.getMessage()); out.put("code", "invalid"); companionReply(reqId, out); return; }
                    final android.net.Network net = tailscaleNetwork();
                    if (net == null) {
                        out.put("error", "Turn on Tailscale to reach the companion at a 100.x address"); out.put("code", "novpn");
                        companionReply(reqId, out); return;
                    }
                    long deadline = System.currentTimeMillis() + Math.max(1000, Math.min(215000, timeoutMs));
                    s = new java.net.Socket();
                    net.bindSocket(s);
                    companionSockets.put(reqId, s);
                    s.connect(new java.net.InetSocketAddress(t.address, t.port), (int) Math.max(1, Math.min(15000, deadline - System.currentTimeMillis())));
                    CompanionHttp.Result r = CompanionHttp.exchange(s, t, token, body, deadline);
                    out.put("status", r.status); out.put("body", r.body);
                } catch (java.net.SocketTimeoutException e) {
                    try { out.put("error", "Home companion timed out"); out.put("code", "timeout"); } catch (Exception ignored) { }
                } catch (Exception e) {
                    try {
                        boolean cancelled = s != null && !companionSockets.containsKey(reqId);
                        out.put("error", cancelled ? "Cancelled" : "Home companion could not be reached: " + e.getClass().getSimpleName());
                        out.put("code", cancelled ? "cancelled" : "network");
                    } catch (Exception ignored) { }
                } finally {
                    companionSockets.remove(reqId);
                    if (s != null) try { s.close(); } catch (Exception ignored) { }
                }
                companionReply(reqId, out);
            } });
        }
        /** The phone's network when it is a VPN carrying a Tailscale address, else null. */
        private android.net.Network tailscaleNetwork() {
            android.net.ConnectivityManager cm = getSystemService(android.net.ConnectivityManager.class);
            android.net.Network net = cm == null ? null : cm.getActiveNetwork();
            android.net.NetworkCapabilities caps = net == null ? null : cm.getNetworkCapabilities(net);
            android.net.LinkProperties lp = net == null ? null : cm.getLinkProperties(net);
            if (caps != null && caps.hasTransport(android.net.NetworkCapabilities.TRANSPORT_VPN) && lp != null)
                for (android.net.LinkAddress la : lp.getLinkAddresses()) if (CompanionHttp.tailnetAddress(la.getAddress())) return net;
            return null;
        }
        @JavascriptInterface public void companionHttpCancel(final int reqId) {
            java.net.Socket s = companionSockets.remove(reqId);
            if (s != null) try { s.close(); } catch (Exception ignored) { }
        }
        /** Keys kept on the companion (ServerKeys): the page sees which ids are here, never a value. */
        @JavascriptInterface public String serverKeys() {
            try { return keyVault().status().toString(); } catch (Exception e) { return "{\"ids\":[],\"at\":0}"; }
        }
        @JavascriptInterface public void serverKeysFetch(final int reqId, final String url, final String token) {
            companionRequests.execute(new Runnable() { public void run() {
                JSONObject out;
                try {
                    out = keyVault().fetch(url, token, new ServerKeys.Tunnel() { public java.net.Socket connect(CompanionHttp.Target t, long deadline) throws Exception {
                        android.net.Network net = tailscaleNetwork();
                        if (net == null) throw new ServerKeys.NoVpn();
                        java.net.Socket s = new java.net.Socket();
                        try { net.bindSocket(s); s.connect(new java.net.InetSocketAddress(t.address, t.port), (int) Math.max(1, Math.min(10000, deadline - System.currentTimeMillis()))); }
                        catch (Exception e) { try { s.close(); } catch (Exception ignored) { } throw e; }
                        return s;
                    } });
                } catch (Exception e) { out = new JSONObject(); try { out.put("error", "network"); out.put("code", "network"); } catch (Exception ignored) { } }
                reply(reqId, out);
            } });
        }
        @JavascriptInterface public void serverKeysClear(final int reqId) { keyVault().clear(); reply(reqId, new JSONObject()); }
        /** 0.0.604: keylessgas tells the user Google's limited view leaves prices incomplete (at most daily, page side). */
        @JavascriptInterface public void priceNotice(final String title,final String text){main.post(()->{
            try{queueNotificationPermission();String t=title==null?"":title,x=text==null?"":text;TripQueueService.priceNotice(MainActivity.this,t.length()>80?t.substring(0,80):t,x.length()>400?x.substring(0,400):x);}catch(Exception e){android.util.Log.w("Gasket","price notice",e);}
        });}
        @JavascriptInterface public void tripQueue(final int id,final String action,final String payload){main.post(()->{
            try{
                if(!java.util.Arrays.asList("start","progress","ready","check","clear","finish","stop").contains(action))throw new IllegalArgumentException("Unknown queue action");
                if("clear".equals(action)){ // the website check passed, was skipped or its scan ended
                    if(pendingQueueNotification!=null&&!pendingQueueNotification.optString("site","").isEmpty())pendingQueueNotification=null;
                    TripQueueService.clearCheck(MainActivity.this);js("onNativeResult("+id+",{ok:true})");return;
                }
                JSONObject p=new JSONObject(payload);Intent i=new Intent(MainActivity.this,TripQueueService.class).putExtra("action",action);
                for(String k:new String[]{"title","text","car","trip","site"})i.putExtra(k,p.optString(k,""));
                if("ready".equals(action)||"check".equals(action)){
                    pendingQueueNotification=p;queueNotificationPermission();
                    TripQueueService.alert(MainActivity.this,p.optString("title"),p.optString("text"),p.optString("car"),p.optString("trip"),p.optString("site"));js("onNativeResult("+id+",{ok:true})");return;
                }
                if("start".equals(action)){
                    queueNotificationPermission();
                    startForegroundService(i);
                }else startService(i);
                js("onNativeResult("+id+",{ok:true,notifications:"+(android.os.Build.VERSION.SDK_INT<33||checkSelfPermission("android.permission.POST_NOTIFICATIONS")==PackageManager.PERMISSION_GRANTED)+"})");
            }catch(Exception e){js("onNativeResult("+id+",{error:"+q(e.getClass().getSimpleName())+"})");}
        });}
        @JavascriptInterface public void startupStage(final String text) { runOnUiThread(() -> { if(startupText!=null)startupText.setText("Gasket\n\n"+(text==null?"Getting ready…":text.substring(0,Math.min(160,text.length())))); }); }
        @JavascriptInterface public void startupReady(final String report) { runOnUiThread(() -> {
            if(startupLayout!=null){root.removeView(startupLayout);startupLayout=null;startupText=null;startupSpinner=null;}
            try { JSONObject timing=new JSONObject();timing.put("nativePrepareMs",startupPrepared);timing.put("totalMs",android.os.SystemClock.elapsedRealtime()-startupStarted);timing.put("web",new JSONObject(report));js("window.FLog&&FLog.info('startup','Native startup timings',"+timing.toString()+")"); } catch(Exception ignored) { }
        }); }
        @JavascriptInterface public String aiStatus() { return gemma().status().toString(); }
        @JavascriptInterface public void aiCommand(int reqId, String command) { gemma().command(reqId, command); }
        @JavascriptInterface public void aiGenerate(int reqId, String prompt) { gemma().generate(reqId, prompt); }
        @JavascriptInterface public void aiNotices(final int reqId) {
            new Thread(() -> {
                JSONObject value = new JSONObject();
                try (InputStream input = getAssets().open("runtime-notices.txt")) { value.put("body", readAll(input)); }
                catch (Exception failure) { try { value.put("error", "Runtime notices could not be read."); } catch (Exception ignored) { } }
                reply(reqId, value);
            }, "AI-license-notices").start();
        }
        /** Debug log lives in a private file (only when you turn debug logging on). */
        @JavascriptInterface
        public void saveLog(String text) {
            try {
                java.io.FileOutputStream f = openFileOutput("debug-log.json", MODE_PRIVATE);
                f.write(text.getBytes("UTF-8"));
                f.close();
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public String loadLog() {
            try { return readAll(openFileInput("debug-log.json")); } catch (Exception e) { return ""; }
        }

        /** Android share sheet with plain text (trip summaries, troubleshooting reports). */
        @JavascriptInterface
        public void shareText(final String subject, final String text) {
            main.post(new Runnable() {
                public void run() {
                    Intent i = new Intent(Intent.ACTION_SEND);
                    i.setType("text/plain");
                    i.putExtra(Intent.EXTRA_SUBJECT, subject);
                    i.putExtra(Intent.EXTRA_TEXT, text);
                    try { startActivity(Intent.createChooser(i, subject)); }
                    catch (Exception e) { js("window.toast&&toast(" + q("No app can share that.") + ")"); }
                }
            });
        }

        /**
         * Saves a (possibly large) text file to Downloads/Gasket off the main thread, then offers it to other apps as a
         * file — not as pasted text, which makes the share sheet crawl on big reports. Replies {path} or {error}.
         */
        @JavascriptInterface
        public void saveAndShare(final int reqId, final String name, final String mime, final String text, final String subject) {
            byte[] data;
            try { data = text.getBytes("UTF-8"); } catch (Exception e) { data = new byte[0]; }
            saveShare(reqId, name, mime, data, subject, null);
        }

        /** A binary file (base64 from the page: a .gasket trip, 0.0.626) saved to Downloads/Gasket and shared, with an optional message. */
        @JavascriptInterface
        public void saveAndShareBytes(final int reqId, final String name, final String mime, final String b64, final String subject, final String text) {
            byte[] data;
            try { data = android.util.Base64.decode(b64, android.util.Base64.DEFAULT); }
            catch (Exception e) { JSONObject o = new JSONObject(); try { o.put("error", "bad file data"); } catch (Exception ignored) { } reply(reqId, o); return; }
            saveShare(reqId, name, mime, data, subject, text);
        }

        private void saveShare(final int reqId, final String name, final String mime, final byte[] data, final String subject, final String text) {
            new Thread(new Runnable() {
                public void run() {
                    final JSONObject o = new JSONObject();
                    Uri uri = null;
                    try {
                        String savedName = name.replaceAll("[^A-Za-z0-9._ -]", "_");
                        android.content.ContentValues v = new android.content.ContentValues();
                        v.put("_display_name", savedName);
                        v.put("mime_type", mime);
                        v.put("relative_path", "Download/Gasket");
                        uri = getContentResolver().insert(Uri.parse("content://media/external/downloads"), v);
                        if (uri == null) throw new Exception("couldn't create the file");
                        OutputStream os = getContentResolver().openOutputStream(uri);
                        os.write(data);
                        os.close();
                        o.put("path", "Downloads/Gasket/" + savedName);
                    } catch (Exception e) { try { o.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                    final Uri u = uri;
                    main.post(new Runnable() {
                        public void run() {
                            if (u != null && !o.has("error")) {
                                Intent i = new Intent(Intent.ACTION_SEND);
                                i.setType(mime);
                                i.putExtra(Intent.EXTRA_SUBJECT, subject);
                                i.putExtra(Intent.EXTRA_STREAM, u);
                                if (text != null && !text.isEmpty()) i.putExtra(Intent.EXTRA_TEXT, text);
                                i.setClipData(android.content.ClipData.newRawUri(subject, u));
                                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                                try { startActivity(Intent.createChooser(i, subject)); }
                                catch (Exception e) { js("window.toast&&toast(" + q("No app can share that.") + ")"); }
                            }
                            reply(reqId, o);
                        }
                    });
                }
            }).start();
        }

        /** Saves a file to Downloads/Gasket (no storage permission needed on Android 10+). Returns where, or an error. */
        @JavascriptInterface
        public String saveDownload(String name, String mime, String text) {
            try {
                android.content.ContentValues v = new android.content.ContentValues();
                v.put("_display_name", name.replaceAll("[^A-Za-z0-9._ -]", "_"));
                v.put("mime_type", mime);
                v.put("relative_path", "Download/Gasket");
                Uri uri = getContentResolver().insert(Uri.parse("content://media/external/downloads"), v);
                if (uri == null) return "error: couldn't create the file";
                OutputStream os = getContentResolver().openOutputStream(uri);
                os.write(text.getBytes("UTF-8"));
                os.close();
                return "Downloads/Gasket/" + name;
            } catch (Exception e) {
                return "error: " + e.getMessage();
            }
        }

        /** Full backup (with API keys, caches, history and lookup counts) to Downloads/Gasket. Replies {path, prefs, kv} or {error}. */
        @JavascriptInterface
        public void backupAll(final int reqId, final String name) {
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o;
                    try { o = writeBackup(name); }
                    catch (Exception e) { o = new JSONObject(); try { o.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                    reply(reqId, o);
                }
            }).start();
        }

        /** Pick a full backup and replace this install's data with it. Replies {prefs, kv, from}, {cancelled} or {error}. */
        @JavascriptInterface
        public void pickAndRestore(final int reqId) {
            main.post(new Runnable() {
                public void run() {
                    restoreReq = reqId;
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                    try { startActivityForResult(i, RESTORE_FILE); }
                    catch (Exception e) {
                        JSONObject o = new JSONObject();
                        try { o.put("error", "No file picker available"); } catch (Exception ignored) { }
                        reply(reqId, o); restoreReq = -1;
                    }
                }
            });
        }

        /** Opens Android's image picker and returns a compressed image data URL to the car selector. */
        @JavascriptInterface
        public void pickImageFile(final int reqId) {
            main.post(new Runnable() {
                public void run() {
                    imagePickReq = reqId;
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("image/*");
                    try { startActivityForResult(i, PICK_IMAGE); }
                    catch (Exception e) {
                        JSONObject o = new JSONObject();
                        try { o.put("error", "No image picker available"); } catch (Exception ignored) { }
                        reply(reqId, o); imagePickReq = -1;
                    }
                }
            });
        }

        /** Opens the system file picker for a Gasket data file to import (old Fuel+ exports work too); the text comes back via onNativeResult. */
        @JavascriptInterface
        public void pickTextFile(final int reqId) {
            main.post(new Runnable() {
                public void run() {
                    pickReq = reqId;
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    i.addCategory(Intent.CATEGORY_OPENABLE);
                    i.setType("*/*");
                    i.putExtra(Intent.EXTRA_MIME_TYPES, new String[] {"application/json", "text/plain", "application/octet-stream"});
                    try { startActivityForResult(i, PICK_FILE); }
                    catch (Exception e) {
                        JSONObject o = new JSONObject();
                        try { o.put("error", "No file picker available"); } catch (Exception ignored) { }
                        reply(reqId, o); pickReq = -1;
                    }
                }
            });
        }

        @JavascriptInterface
        public String appVersion() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "?"; }
        }

        @JavascriptInterface
        public boolean gasBatch() { return true; }

        @JavascriptInterface
        public String memoryInfo() {
            JSONObject result = new JSONObject();
            try {
                ActivityManager manager = (ActivityManager)getSystemService(Context.ACTIVITY_SERVICE);
                ActivityManager.MemoryInfo memory = new ActivityManager.MemoryInfo();
                manager.getMemoryInfo(memory);
                result.put("totalMem", memory.totalMem); result.put("availMem", memory.availMem);
                result.put("lowMemory", memory.lowMemory || manager.isLowRamDevice());
                Runtime runtime = Runtime.getRuntime();
                // This is the app's Java heap, NOT WebView renderer memory or whole-process PSS.
                result.put("appHeapUsed", runtime.totalMemory() - runtime.freeMemory());
                result.put("appHeapMax", runtime.maxMemory());
                result.put("readerRecycles", gasReaderRecycles); result.put("rendererLosses", gasRendererLosses);
            } catch (Exception ignored) { }
            return result.toString();
        }

        @JavascriptInterface public void setVisualDiagnostics(final boolean enabled){main.post(()->{visualLogging=enabled;synchronized(MainActivity.this){if(gemma!=null)gemma.setDiagnosticLogging(enabled);}if(!enabled&&aiFrames!=null){getWindow().removeOnFrameMetricsAvailableListener(aiFrames);aiFrames=null;main.removeCallbacks(frameTick);}});}
        @JavascriptInterface public void visualSnapshot(final int reqId){
            main.post(()->{final JSONObject value=new JSONObject();try{
                value.put("timestamp",System.currentTimeMillis());value.put("windowFocus",hasWindowFocus());value.put("width",web==null?0:web.getWidth());value.put("height",web==null?0:web.getHeight());
                android.view.Display d=getWindowManager().getDefaultDisplay();value.put("refreshHz",d.getRefreshRate());value.put("rotation",d.getRotation());value.put("displayState",d.getState());
                value.put("hardwareAccelerated",web!=null&&web.isHardwareAccelerated());PackageInfo p=WebView.getCurrentWebViewPackage();if(p!=null)value.put("webView",p.versionName);
                value.put("osRelease",android.os.Build.VERSION.RELEASE);value.put("osIncremental",android.os.Build.VERSION.INCREMENTAL);value.put("securityPatch",android.os.Build.VERSION.SECURITY_PATCH);value.put("sdk",android.os.Build.VERSION.SDK_INT);
                if(aiFrames!=null)emitFrameBucket("user_marker");
            }catch(Exception ignored){}
            new Thread(()->{try{value.put("pssKb",android.os.Debug.getPss());value.put("memory",new JSONObject(memoryInfo()));android.os.PowerManager p=(android.os.PowerManager)getSystemService(POWER_SERVICE);value.put("thermalStatus",p.getCurrentThermalStatus());value.put("powerSave",p.isPowerSaveMode());
                synchronized(MainActivity.this){if(gemma!=null)value.put("ai",gemma.status());}
            }catch(Exception ignored){}reply(reqId,value);},"Gasket-visual-marker").start();});
        }

        @JavascriptInterface
        public void releaseGasReader(final String key) {
            if (!isGasWorker(key)) return;
            main.post(new Runnable() { public void run() {
                SiteWorker worker = workers.get(key);
                if (worker != null) worker.releaseIfIdle();
            }});
        }

        // 0.0.609 (owner): Forget stations also empties the WebView HTTP cache (shared by every WebView in the app), so no
        // Google answer cached by a site reader can bring old stations or prices back, and every gas reader's page is dropped.
        @JavascriptInterface
        public void clearWebCache() {
            main.post(new Runnable() { public void run() {
                for (SiteWorker worker : workers.values()) if (isGasWorker(worker.key)) worker.releaseIfIdle();
                if (web != null) web.clearCache(true);
            }});
        }

        @JavascriptInterface
        public void releaseGasReaders() {
            main.post(new Runnable() { public void run() {
                for (SiteWorker worker : workers.values()) {
                    if (isGasWorker(worker.key)) worker.releaseIfIdle();
                }
            }});
        }

        @JavascriptInterface
        public int routeCallsThisMonth() { return prefs().getInt(routeMonthKey(), 0); }

        @JavascriptInterface
        public int hereCallsThisMonth() { return prefs().getInt(hereMonthKey(), 0); }

        /**
         * HERE Routing v8 toll prices for one route option (optional HERE key; Route compares toll and toll-free roads).
         * query = the request without the key (only HERE's own parameter characters); the key is added here, never in
         * a URL the page builds or logs. Each request is counted (it uses one HERE car route and one toll cost
         * transaction) and refused at the monthly cap, atomically, like the Routes cap.
         */
        @JavascriptInterface
        public void fetchHere(final int reqId, final String given, final String query, final int monthlyCap) {
            final String key = keyVault().use(given, "hereKey");
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o = new JSONObject();
                    try {
                        if (key == null || !key.matches("[A-Za-z0-9_\\-]{10,128}")) throw new Exception("That HERE key doesn't look right");
                        if (query == null || query.length() > 4000 || !query.matches("[A-Za-z0-9=&%,._!\\-]+")) throw new Exception("Bad HERE request");
                        synchronized (MainActivity.this) {
                            int used = prefs().getInt(hereMonthKey(), 0);
                            if (monthlyCap > 0 && used >= monthlyCap) {
                                o.put("error", "Monthly HERE routing lookup cap reached (" + used + "/" + monthlyCap + ").");
                                o.put("code", "here_cap"); reply(reqId, o); return;
                            }
                            if (!prefs().edit().putInt(hereMonthKey(), used + 1).commit()) throw new Exception("Could not save HERE usage; request stopped");
                        }
                        HttpURLConnection c = (HttpURLConnection) new URL("https://router.hereapi.com/v8/routes?" + query + "&apiKey=" + java.net.URLEncoder.encode(key, "UTF-8")).openConnection();
                        c.setConnectTimeout(15000); c.setReadTimeout(30000);
                        c.setRequestProperty("Accept", "application/json");
                        int st = c.getResponseCode();
                        String body = readAll(st >= 400 ? c.getErrorStream() : c.getInputStream());
                        if (st >= 400) { o.put("status", st); o.put("error", "HERE error " + st); }
                        o.put("body", body);
                    } catch (Exception e) { try { o.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                    reply(reqId, o);
                }
            }).start();
        }

        /**
         * Address / place lookup: returns full Google addresses with place IDs and coordinates, biased toward
         * (lat, lng) when given. Basic fields only (Text Search Essentials), counted separately from price lookups.
         */
        @JavascriptInterface
        public void placesFind(final int reqId, final String given, final String query, final double lat, final double lng, final boolean bias, final double radiusM) {
            final String apiKey = keyVault().use(given, "apiKey");
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o = new JSONObject();
                    try {
                        JSONObject body = new JSONObject();
                        body.put("textQuery", query);
                        body.put("pageSize", 5);
                        if (bias) body.put("locationBias", new JSONObject().put("circle", new JSONObject()
                                .put("center", new JSONObject().put("latitude", lat).put("longitude", lng)).put("radius", radiusM > 0 ? Math.min(50000.0, radiusM) : 50000.0)));
                        String k = "fcalls_" + new SimpleDateFormat("yyyy-MM", Locale.US).format(new Date());
                        prefs().edit().putInt(k, prefs().getInt(k, 0) + 1).apply();
                        o.put("body", googlePost(PLACES_URL, apiKey, "places.id,places.displayName,places.formattedAddress,places.location", body.toString(), "Google Places"));
                    } catch (Exception e) { try { o.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                    reply(reqId, o);
                }
            }).start();
        }

        @JavascriptInterface
        public void resolveLink(final int reqId, final String url) {
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o = new JSONObject();
                    try { o.put("url", resolveMapsLink(url)); } catch (Exception e) { try { o.put("error", e.getMessage()); } catch (Exception ignored) { } }
                    reply(reqId, o);
                }
            }).start();
        }

        /** fueleconomy.gov (EPA) vehicle menus and records. */
        @JavascriptInterface
        public void fetchStationRoute(final int reqId, final String given, final String params) {
            final String key = keyVault().use(given, "nrelKey");
            new Thread(() -> {
                JSONObject out=new JSONObject();HttpURLConnection c=null;
                try {
                    if(key==null||!key.matches("[A-Za-z0-9_-]{1,128}")||params==null||params.length()>1000000||params.contains("api_key="))throw new Exception("Invalid station query");
                    c=(HttpURLConnection)new URL("https://developer.nlr.gov/api/alt-fuel-stations/v1/nearby-route.json").openConnection();
                    c.setInstanceFollowRedirects(false);c.setConnectTimeout(10000);c.setReadTimeout(30000);c.setRequestMethod("POST");c.setDoOutput(true);
                    c.setRequestProperty("Content-Type","application/x-www-form-urlencoded");c.setRequestProperty("Accept","application/json");c.setRequestProperty("User-Agent",userAgent());c.setRequestProperty("X-Api-Key",key);
                    byte[] body=params.getBytes("UTF-8");
                    try(java.io.OutputStream os=c.getOutputStream()){os.write(body);}
                    int status=c.getResponseCode();out.put("status",status);out.put("remaining",c.getHeaderField("X-RateLimit-Remaining"));out.put("limit",c.getHeaderField("X-RateLimit-Limit"));if(status!=200)throw new Exception("HTTP "+status);
                    try(InputStream in=c.getInputStream();java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream()){
                        byte[] buf=new byte[16384];int n;while((n=in.read(buf))!=-1){if(bytes.size()+n>12000000)throw new Exception("Station response too large");bytes.write(buf,0,n);}out.put("body",bytes.toString("UTF-8"));
                    }
                }catch(Exception e){try{out.put("error",e.getMessage());}catch(Exception ignored){}}finally{if(c!=null)c.disconnect();}
                reply(reqId,out);
            }).start();
        }

        private ChargerInventory inventory;
        private synchronized ChargerInventory inventory() {
            if(inventory==null)inventory=new ChargerInventory(getFilesDir());
            return inventory;
        }

        /** Fixed provider URLs and header-only credentials: never expose keys in URLs, logs or exports. */
        @JavascriptInterface
        public void chargerInventory(final int reqId, final String action, final String value) {
            final ChargerInventory selected=inventory();final long ticket=selected.generation();
            if("clear".equals(action)||"cancel".equals(action))selected.cancel();
            new Thread(() -> {
                JSONObject out;
                try {
                    ChargerInventory inv=selected;
                    if("download".equals(action))out=inv.download(keyVault().use(value,"nrelKey"),userAgent(), count -> js("window.onNativeProgress&&onNativeProgress("+reqId+","+count+",0)"),ticket);
                    else if("query".equals(action))out=inv.query(value);
                    else if("cancel".equals(action))out=inv.status();
                    else if("clear".equals(action)){inv.clear();out=inv.status();}
                    else if("status".equals(action))out=inv.status();
                    else throw new Exception("Unknown inventory action");
                }catch(Exception e){out=new JSONObject();try{out=inventory().status();}catch(Exception ignored){}try{out.put("error",e.getMessage());}catch(Exception ignored){}}
                reply(reqId,out);
            }).start();
        }

        /** Recreation.gov RIDB campgrounds: user-started download of only the facilities file (RidbCampgrounds). */
        @JavascriptInterface
        public void restInventory(final int reqId, final String action) {
            if ("cancel".equals(action)) { ridbCancel.set(true); reply(reqId, new JSONObject()); return; }
            if (!"download".equals(action)) { JSONObject out = new JSONObject(); try { out.put("error", "Unknown rest inventory action"); } catch (Exception ignored) { } reply(reqId, out); return; }
            ridbCancel.set(false);
            new Thread(() -> {
                JSONObject out = new JSONObject();
                try {
                    RidbCampgrounds.Result r = RidbCampgrounds.download(RidbCampgrounds.http(userAgent()), (done, total) -> js("window.onNativeProgress&&onNativeProgress(" + reqId + "," + done + "," + total + ")"), ridbCancel);
                    out.put("rows", new JSONArray(r.rows)); out.put("count", r.count); out.put("bytes", r.bytes);
                } catch (Exception e) { try { out.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                reply(reqId, out);
            }).start();
        }

        @JavascriptInterface
        public void fetchChargerApi(final int reqId, final String provider, final String given, final String params) {
            final String key = keyVault().use(given, "ocmKey");
            new Thread(() -> {
                JSONObject out=new JSONObject();HttpURLConnection c=null;
                try{
                    if(key==null||!key.matches("[A-Za-z0-9_-]{1,128}")||params==null||params.length()>60000||params.matches("(?is).*(?:^|&)(?:key|api_key)=.*"))throw new Exception("Invalid charger query");
                    String base;
                    if("ocm".equals(provider))base="https://api.openchargemap.io/v3/poi/?";
                    else throw new Exception("Unknown charger provider");
                    c=(HttpURLConnection)new URL(base+params).openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(10000);c.setReadTimeout(30000);
                    c.setRequestProperty("X-API-Key",key);c.setRequestProperty("User-Agent",userAgent());c.setRequestProperty("Accept","application/json");
                    int status=c.getResponseCode();out.put("status",status);out.put("remaining",c.getHeaderField("X-RateLimit-Remaining"));out.put("limit",c.getHeaderField("X-RateLimit-Limit"));
                    if(status!=200)throw new Exception("HTTP "+status);
                    try(InputStream in=ChargerInventory.bounded(c.getInputStream(),12000000)){out.put("body",readAll(in));}
                }catch(Exception e){try{out.put("error",e.getMessage());}catch(Exception ignored){}}finally{if(c!=null)c.disconnect();}
                reply(reqId,out);
            }).start();
        }

        private EvAppClient evGuestClient;
        private synchronized EvAppClient evGuestClient() {
            if (evGuestClient == null) evGuestClient = new EvAppClient(MainActivity.this, keyVault());
            return evGuestClient;
        }
        @JavascriptInterface
        public void evGuestConfig(final int reqId, final String args) {
            new Thread(() -> { JSONObject out;
                try { out = evGuestClient().configure(args); }
                catch (Exception e) { out = new JSONObject(); try { out.put("error", "Could not update private EV source settings"); } catch (Exception ignored) {} }
                reply(reqId, out);
            }).start();
        }
        @JavascriptInterface
        public void fetchEvGuest(final int reqId, final String source, final String action, final String args) {
            new Thread(() -> { JSONObject out;
                try { out = evGuestClient().request(source, action, args); }
                catch (Exception e) { out = new JSONObject(); try { out.put("error", "Guest EV source unavailable: " + (e.getMessage()!=null && e.getMessage().startsWith("Guest") ? "credentials required" : "request failed")); } catch (Exception ignored) {} }
                reply(reqId, out);
            }).start();
        }

        @JavascriptInterface
        public void fetchFlo(final int reqId, final String action, final String args) {
            new Thread(() -> {
                JSONObject out=new JSONObject(); HttpURLConnection c=null;
                try {
                    String url="https://emobility.flo.ca/v3.0/parks/",body=null;
                    if("near".equals(action)) {
                        JSONObject p=new JSONObject(args); double lat=p.getDouble("lat"),lng=p.getDouble("lng");
                        if(!Double.isFinite(lat)||!Double.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)throw new Exception("Invalid charger coordinates");
                        url+="nearest";
                        body=new JSONObject().put("geoCoordinates",new JSONObject().put("latitude",lat).put("longitude",lng))
                            .put("filter",new JSONObject().put("networkIds",new JSONArray("[1,6]")).put("connectors",JSONObject.NULL)
                                .put("levels",new JSONArray()).put("rates",new JSONArray()).put("statuses",new JSONArray())
                                .put("minChargingSpeed",JSONObject.NULL).put("maxChargingSpeed",JSONObject.NULL)).toString();
                    } else if("station".equals(action)&&args!=null&&args.matches("[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}"))url+="station/"+args;
                    else throw new Exception("Invalid FLO query");
                    c=(HttpURLConnection)new URL(url).openConnection();c.setInstanceFollowRedirects(false);c.setConnectTimeout(8000);c.setReadTimeout(12000);
                    c.setRequestProperty("User-Agent",userAgent());c.setRequestProperty("Accept","application/json");
                    if(body!=null){c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json; charset=utf-8");
                        try(java.io.OutputStream os=c.getOutputStream()){os.write(body.getBytes("UTF-8"));}}
                    int status=c.getResponseCode();out.put("status",status);if(status==403||status==429)out.put("blocked",true);
                    if(status!=200)throw new Exception("HTTP "+status);
                    try(InputStream in=ChargerInventory.bounded(c.getInputStream(),512000)){out.put("body",readAll(in));}
                } catch(Exception e){try{out.put("error",e.getMessage());}catch(Exception ignored){}}finally{if(c!=null)c.disconnect();}
                reply(reqId,out);
            }).start();
        }

        // Francis Energy's signed-out finder map (Driivz): the page's own anonymous session cookie and CSRF token,
        // then only its two map queries (stations in a small box around a charger, one station's detail).
        private final Object fcnLock = new Object();
        private String fcnCookie = null, fcnCsrf = null;
        private long fcnAt = 0;
        private static final String FCN = "https://driver.francisenergy.com";
        private void fcnCookies(HttpURLConnection c) {
            java.util.List<String> set = c.getHeaderFields().get("Set-Cookie");
            if (set == null || set.isEmpty()) return;
            java.util.LinkedHashMap<String, String> jar = new java.util.LinkedHashMap<>();
            if (fcnCookie != null) for (String kv : fcnCookie.split("; ")) { int i = kv.indexOf('='); if (i > 0) jar.put(kv.substring(0, i), kv); }
            for (String h : set) { String kv = h.split(";", 2)[0].trim(); int i = kv.indexOf('='); if (i > 0) jar.put(kv.substring(0, i), kv); }
            fcnCookie = android.text.TextUtils.join("; ", jar.values());
        }
        private void fcnSession(boolean fresh) throws Exception {
            if (!fresh && fcnCsrf != null && System.currentTimeMillis() - fcnAt < 20 * 60000) return;
            fcnCookie = null; fcnCsrf = null;
            HttpURLConnection c = (HttpURLConnection) new URL(FCN + "/findCharger").openConnection();
            try {
                c.setInstanceFollowRedirects(false); c.setConnectTimeout(8000); c.setReadTimeout(12000);
                c.setRequestProperty("User-Agent", userAgent()); c.setRequestProperty("Accept", "text/html");
                int st = c.getResponseCode(); if (st != 200) throw new Exception("HTTP " + st);
                fcnCookies(c);
                String html; try (InputStream in = ChargerInventory.bounded(c.getInputStream(), 512000)) { html = readAll(in); }
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("name=\"_csrf\" content=\"([A-Za-z0-9-]{8,80})\"").matcher(html);
                if (!m.find()) throw new Exception("Francis Energy's map page changed");
                fcnCsrf = m.group(1); fcnAt = System.currentTimeMillis();
            } finally { c.disconnect(); }
        }

        @JavascriptInterface
        public void fetchFrancis(final int reqId, final String action, final String args) {
            new Thread(() -> {
                JSONObject out = new JSONObject();
                try {
                    String url, body = null;
                    if ("box".equals(action)) {
                        JSONObject p = new JSONObject(args); double lat = p.getDouble("lat"), lng = p.getDouble("lng"), d = 0.003;
                        if (!Double.isFinite(lat) || !Double.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Exception("Invalid charger coordinates");
                        url = FCN + "/stationFacade/findStationsInBounds";
                        body = new JSONObject().put("filterByIsManaged", true).put("filterByBounds", new JSONObject()
                            .put("northEastLat", lat + d).put("northEastLng", lng + d).put("southWestLat", lat - d).put("southWestLng", lng - d)).toString();
                    } else if ("station".equals(action) && args != null && args.matches("\\d{1,9}")) url = FCN + "/stationFacade/findStationById?stationId=" + args;
                    else throw new Exception("Invalid Francis Energy query");
                    synchronized (fcnLock) {
                        for (int attempt = 0; ; attempt++) {
                            fcnSession(attempt > 0);
                            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                            try {
                                c.setInstanceFollowRedirects(false); c.setConnectTimeout(8000); c.setReadTimeout(12000);
                                c.setRequestProperty("User-Agent", userAgent()); c.setRequestProperty("Accept", "application/json");
                                c.setRequestProperty("Cookie", fcnCookie == null ? "" : fcnCookie); c.setRequestProperty("X-CSRF-TOKEN", fcnCsrf);
                                c.setRequestProperty("X-APP-TYPE", "WEB"); c.setRequestProperty("X-JSON-TYPES", "None");
                                if (body != null) { c.setRequestMethod("POST"); c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                                    try (java.io.OutputStream os = c.getOutputStream()) { os.write(body.getBytes("UTF-8")); } }
                                int status = c.getResponseCode(); out.put("status", status);
                                // an expired session answers 401/403: one fresh session, then a refusal is a refusal
                                if ((status == 401 || status == 403) && attempt == 0) continue;
                                if (status == 403 || status == 429) out.put("blocked", true);
                                if (status != 200) throw new Exception("HTTP " + status);
                                fcnCookies(c);
                                try (InputStream in = ChargerInventory.bounded(c.getInputStream(), 512000)) { out.put("body", readAll(in)); }
                                break;
                            } finally { c.disconnect(); }
                        }
                    }
                } catch (Exception e) { try { out.put("error", e.getMessage()); } catch (Exception ignored) { } }
                reply(reqId, out);
            }).start();
        }

        /** A state's road closure list; key: the name of the state key it needs, or "". No address or key goes in the answer. */
        @JavascriptInterface
        public void roadData(final int reqId, final String file, final String sha, final int size, final boolean stored) {
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o = new JSONObject();
                    try { o.put("body", getRoadData(file, sha, size, stored)); } catch (Exception e) { try { o.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                    reply(reqId, o);
                }
            }).start();
        }

        @JavascriptInterface
        public void roadList(final int reqId, final String url, final String header, final String key) {
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o = new JSONObject();
                    try { o.put("body", getRoadList(url, header, key)); } catch (Exception e) { try { o.put("error", e instanceof JsonHttpException ? e.getMessage() : e.getClass().getSimpleName()); if (e instanceof JsonHttpException) o.put("status", ((JsonHttpException) e).status); } catch (Exception ignored) { } }
                    reply(reqId, o);
                }
            }).start();
        }

        @JavascriptInterface
        public void fetchJson(final int reqId, final String url) {
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o = new JSONObject();
                    try { o.put("body", getJson(url)); } catch (Exception e) { try { o.put("error", String.valueOf(e.getMessage())); if (e instanceof JsonHttpException) { JsonHttpException h=(JsonHttpException)e; o.put("status",h.status); if(h.retryAfter!=null)o.put("retryAfter",h.retryAfter); if(h.reason!=null&&!h.reason.isEmpty())o.put("reason",h.reason); } } catch (Exception ignored) { } }
                    reply(reqId, o);
                }
            }).start();
        }

        /** garage/epa-offline: the saved EPA list (Settings → Data downloads). */
        @JavascriptInterface
        public String epaListStatus() { return MainActivity.this.epaListStatus().toString(); }
        @JavascriptInterface
        public boolean epaListDelete() { return deleteEpaList(); }
        @JavascriptInterface
        public void epaListDownload(final int reqId, final String ts) {
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o;
                    try { o = downloadEpaList(ts); }
                    catch (Exception e) { o = new JSONObject(); try { o.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                    reply(reqId, o);
                }
            }).start();
        }
        /** The Internet Archive's newest saved copy of the list: {timestamp} or {error}. */
        @JavascriptInterface
        public void epaListNewest(final int reqId) {
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o = new JSONObject();
                    try { String ts = epaNewest(); if (ts.isEmpty()) o.put("error", "the Internet Archive didn't answer"); else o.put("timestamp", ts); } catch (Exception ignored) { }
                    reply(reqId, o);
                }
            }).start();
        }
        /** Mobile data and other metered connections: no automatic downloads or checks there. */
        @JavascriptInterface
        public boolean networkMetered() {
            try { android.net.ConnectivityManager cm = getSystemService(android.net.ConnectivityManager.class); return cm == null || cm.isActiveNetworkMetered(); } catch (Exception e) { return true; }
        }

        /** 0.0.612: an EPA request answered from the EPA's own list as the Internet Archive saved it (fueleconomy.gov down). */
        @JavascriptInterface
        public void epaArchive(final int reqId, final String path) {
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o = new JSONObject();
                    try {
                        if (path == null || path.length() > 400) throw new Exception("Invalid EPA request");
                        EpaArchive a = loadEpaArchive();
                        String body = a.answer(path);
                        if (body == null) throw new Exception("not in the saved EPA list");
                        o.put("body", body);
                        o.put("archived", epaArchiveStamp());
                    } catch (Exception e) { try { String m = String.valueOf(e.getMessage()); o.put("error", m); if ("not_downloaded".equals(m)) o.put("code", "not_downloaded"); } catch (Exception ignored) { } }
                    reply(reqId, o);
                }
            }).start();
        }

        @JavascriptInterface
        public void restWeatherRequest(final int reqId, final String args) {
            new Thread(new Runnable() {
                public void run() {
                    JSONObject out;
                    try { out=RestWeatherHttp.request(new JSONObject(args), android.webkit.WebSettings.getDefaultUserAgent(MainActivity.this)); }
                    catch(Exception e){out=new JSONObject();try{out.put("error","Weather request could not start");}catch(Exception ignored){}}
                    reply(reqId,out);
                }
            }).start();
        }

        private byte[] iconBytes(String url, String[] finalUrl) throws Exception {
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(8000); c.setReadTimeout(12000); c.setInstanceFollowRedirects(true);
            c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 15; Pixel) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Mobile Safari/537.36");
            c.setRequestProperty("Accept", "image/avif,image/webp,image/png,image/*,text/html;q=0.9,*/*;q=0.8");
            if (c.getResponseCode() >= 400) throw new Exception("HTTP " + c.getResponseCode());
            InputStream is = c.getInputStream();
            java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
            byte[] buf = new byte[8192]; int n;
            while ((n = is.read(buf)) > 0) { bo.write(buf, 0, n); if (bo.size() > 1500000) throw new Exception("too big"); }
            is.close();
            if (finalUrl != null) finalUrl[0] = c.getURL().toString();
            return bo.toByteArray();
        }

        /** Fuel API (car pictures by trim and paint): path under /v1/json/, the owner's key sent as the Basic-auth user (never in the URL, never logged). */
        @JavascriptInterface
        public void fetchFuel(final int reqId, final String path, final String given) {
            final String key = keyVault().use(given, "fuelKey");
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o = new JSONObject();
                    try {
                        if (path == null || path.startsWith("/") || path.contains("..") || path.contains("://")) throw new Exception("Bad path");
                        HttpURLConnection c = (HttpURLConnection) new URL("https://api.fuelapi.com/v1/json/" + path).openConnection();
                        c.setConnectTimeout(10000); c.setReadTimeout(20000);
                        c.setRequestProperty("Accept", "application/json");
                        c.setRequestProperty("Authorization", "Basic " + android.util.Base64.encodeToString((key + ":").getBytes("UTF-8"), android.util.Base64.NO_WRAP));
                        int st = c.getResponseCode();
                        String body = readAll(st >= 400 ? c.getErrorStream() : c.getInputStream());
                        if (st >= 400) o.put("status", st);
                        o.put("body", body);
                    } catch (Exception e) { try { o.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                    reply(reqId, o);
                }
            }).start();
        }

        /** Downloads a selected Fuel API vehicle image into Downloads/Gasket for attaching to ChatGPT. Only approved car-picture hosts are accepted. */
        @JavascriptInterface
        public void saveCarImage(final int reqId, final String url, final String name) {
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o = new JSONObject();
                    try {
                        if (!hostAllowed(url, PIC_HOSTS)) throw new Exception("Image host not allowed");
                        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                        c.setConnectTimeout(10000); c.setReadTimeout(30000); c.setInstanceFollowRedirects(true);
                        c.setRequestProperty("User-Agent", userAgent());
                        int code = c.getResponseCode();
                        if (code < 200 || code >= 300) throw new Exception("Image server returned HTTP " + code);
                        String mime = c.getContentType();
                        if (mime == null || !mime.toLowerCase(Locale.US).startsWith("image/")) throw new Exception("Fuel API link did not return an image");
                        String cleanMime = mime.split(";")[0].toLowerCase(Locale.US);
                        String ext = cleanMime.equals("image/png") ? ".png" : cleanMime.equals("image/webp") ? ".webp" : cleanMime.equals("image/jpeg") ? ".jpg" : cleanMime.equals("image/gif") ? ".gif" : ".img";
                        String baseName = name.replaceAll("[^A-Za-z0-9._ -]", "_").replaceFirst("(?i)\\.(webp|png|jpe?g|gif|img)$", "");
                        String savedName = baseName + ext;
                        android.content.ContentValues values = new android.content.ContentValues();
                        values.put("_display_name", savedName);
                        values.put("mime_type", cleanMime);
                        values.put("relative_path", "Download/Gasket");
                        Uri uri = getContentResolver().insert(Uri.parse("content://media/external/downloads"), values);
                        if (uri == null) throw new Exception("Could not create a file in Downloads/Gasket");
                        InputStream is = c.getInputStream();
                        OutputStream os = getContentResolver().openOutputStream(uri);
                        byte[] buf = new byte[8192]; int n, total = 0;
                        while ((n = is.read(buf)) > 0) {
                            total += n;
                            if (total > 20 * 1024 * 1024) throw new Exception("Image is too large (20 MB maximum)");
                            os.write(buf, 0, n);
                        }
                        is.close(); os.close(); c.disconnect();
                        o.put("path", "Downloads/Gasket/" + name);
                    } catch (Exception e) { try { o.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                    reply(reqId, o);
                }
            }).start();
        }

        /** A car's picture (NHTSA's vehicle photo, a Wikimedia Commons photo, or Fuel API's in a paint color), shrunk to at most 640 px wide and handed back as a WebP data URL to keep. */
        @JavascriptInterface
        public void fetchImage(final int reqId, final String url) {
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o = new JSONObject();
                    try {
                        if (!hostAllowed(url, PIC_HOSTS)) throw new Exception("Host not allowed");
                        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                        c.setConnectTimeout(8000); c.setReadTimeout(20000); c.setInstanceFollowRedirects(true);
                        c.setRequestProperty("User-Agent", userAgent());     // Wikimedia asks apps to say who they are
                        if (c.getResponseCode() >= 400) throw new Exception("HTTP " + c.getResponseCode());
                        InputStream is = c.getInputStream();
                        java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
                        byte[] buf = new byte[8192]; int n;
                        while ((n = is.read(buf)) > 0) { bo.write(buf, 0, n); if (bo.size() > 6000000) throw new Exception("too big"); }
                        is.close();
                        byte[] data = bo.toByteArray();
                        android.graphics.Bitmap bm = android.graphics.BitmapFactory.decodeByteArray(data, 0, data.length);
                        if (bm == null) throw new Exception("not an image");
                        int w = bm.getWidth(), h = bm.getHeight();
                        if (w > 640) { float sc = 640f / w; bm = android.graphics.Bitmap.createScaledBitmap(bm, 640, Math.max(1, Math.round(h * sc)), true); }
                        java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
                        bm.compress(android.graphics.Bitmap.CompressFormat.WEBP, 82, out);
                        o.put("body", "data:image/webp;base64," + android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP));
                        o.put("w", bm.getWidth()); o.put("h", bm.getHeight());
                    } catch (Exception e) { try { o.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                    reply(reqId, o);
                }
            }).start();
        }

        /** A brand's own icon (its website's favicon), shrunk to at most 96 px and handed back as a PNG data URL. */
        @JavascriptInterface
        public void fetchIcon(final int reqId, final String url) {
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o = new JSONObject();
                    try {
                        if (!hostAllowed(url, ICON_HOSTS)) throw new Exception("Host not allowed");
                        String[] fin = new String[1];
                        byte[] data = iconBytes(url, fin);
                        // a web page (the brand's home page): use the icon it links to — the biggest one it lists
                        String head = new String(data, 0, Math.min(data.length, 200000), "UTF-8");
                        if (head.trim().startsWith("<") && head.toLowerCase(Locale.US).contains("<html")) {
                            String best = null; int bestSz = -1;
                            java.util.regex.Matcher m = java.util.regex.Pattern.compile("<link\\b[^>]*>", java.util.regex.Pattern.CASE_INSENSITIVE).matcher(head);
                            while (m.find()) {
                                String tag = m.group();
                                java.util.regex.Matcher rel = java.util.regex.Pattern.compile("rel\\s*=\\s*[\"']([^\"']+)", java.util.regex.Pattern.CASE_INSENSITIVE).matcher(tag);
                                java.util.regex.Matcher href = java.util.regex.Pattern.compile("href\\s*=\\s*[\"']([^\"']+)", java.util.regex.Pattern.CASE_INSENSITIVE).matcher(tag);
                                if (!rel.find() || !href.find() || !rel.group(1).toLowerCase(Locale.US).contains("icon")) continue;
                                if (href.group(1).toLowerCase(Locale.US).endsWith(".svg")) continue;
                                int sz = rel.group(1).toLowerCase(Locale.US).contains("apple") ? 180 : 32;
                                java.util.regex.Matcher sm = java.util.regex.Pattern.compile("sizes\\s*=\\s*[\"'](\\d+)").matcher(tag);
                                if (sm.find()) sz = Integer.parseInt(sm.group(1));
                                if (sz > bestSz) { bestSz = sz; best = href.group(1).replace("&amp;", "&"); }
                            }
                            if (best == null) throw new Exception("no icon on the page");
                            String abs = new URL(new URL(fin[0]), best).toString();
                            if (!abs.startsWith("https://")) throw new Exception("icon not https");
                            data = iconBytes(abs, fin);
                        }
                        android.graphics.Bitmap bm = android.graphics.BitmapFactory.decodeByteArray(data, 0, data.length);
                        if (bm == null) throw new Exception("not an image");
                        int w = bm.getWidth(), h = bm.getHeight();
                        if (Math.max(w, h) > 96) {
                            float s = 96f / Math.max(w, h);
                            bm = android.graphics.Bitmap.createScaledBitmap(bm, Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)), true);
                        }
                        java.io.ByteArrayOutputStream png = new java.io.ByteArrayOutputStream();
                        bm.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, png);
                        o.put("body", "data:image/png;base64," + android.util.Base64.encodeToString(png.toByteArray(), android.util.Base64.NO_WRAP));
                        o.put("w", w); o.put("h", h);
                    } catch (Exception e) { try { o.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                    reply(reqId, o);
                }
            }).start();
        }

        @JavascriptInterface
        public void computeRoute(final int reqId, final String given, final String bodyJson, final int monthlyCap) {
            final String apiKey = keyVault().use(given, "apiKey");
            new Thread(new Runnable() {
                public void run() {
                    JSONObject o = new JSONObject();
                    try {
                        String body = new JSONObject(bodyJson).toString();
                        // Reserve atomically before sending: simultaneous legs/alternative rebuilds
                        // must not race past the separate Routes cap. Count attempts conservatively.
                        synchronized (MainActivity.this) {
                            int used=prefs().getInt(routeMonthKey(),0);
                            if(monthlyCap>0&&used>=monthlyCap){
                                o.put("error","Monthly Routes API cap reached ("+used+"/"+monthlyCap+"). Saved routes still work.");
                                o.put("code","route_cap");reply(reqId,o);return;
                            }
                            if(!prefs().edit().putInt(routeMonthKey(),used+1).commit())throw new Exception("Could not save Routes usage; request stopped");
                        }
                        o.put("body", googlePost(ROUTES_URL, apiKey, ROUTES_MASK, body, "Google Routes"));
                    } catch (Exception e) { try { o.put("error", String.valueOf(e.getMessage())); } catch (Exception ignored) { } }
                    reply(reqId, o);
                }
            }).start();
        }

        /**
         * Text Search along route. jobs = [{q, polyline, lat, lng, pages}] (lat/lng = where that piece of the
         * route starts, for detour summaries). Each request counts toward the monthly Places cap.
         */
        @JavascriptInterface
        public void routeSearch(final int reqId, final String given, final String jobsJson, final int monthlyCap) {
            final String apiKey = keyVault().use(given, "apiKey");
            new Thread(new Runnable() {
                public void run() {
                    final JSONObject out = new JSONObject();
                    final JSONArray results = new JSONArray(), errors = new JSONArray();
                    try {
                        final JSONArray jobs = new JSONArray(jobsJson);
                        final int n = jobs.length();
                        final java.util.concurrent.atomic.AtomicInteger done = new java.util.concurrent.atomic.AtomicInteger(0);
                        final java.util.concurrent.atomic.AtomicBoolean stop = new java.util.concurrent.atomic.AtomicBoolean(false);
                        // several lookups at once (Google allows plenty of parallel requests); the monthly counter is shared
                        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(Math.max(1, Math.min(6, n)));
                        for (int ii = 0; ii < n; ii++) {
                            final int i = ii;
                            pool.execute(new Runnable() {
                                public void run() {
                                    try {
                                        JSONObject job = jobs.getJSONObject(i);
                                        String token = null;
                                        int pages = Math.max(1, Math.min(3, job.optInt("pages", 1)));
                                        for (int pg = 0; pg < pages && !stop.get(); pg++) {
                                            synchronized (MainActivity.this) {
                                                int used = prefs().getInt(monthKey(), 0);
                                                if (monthlyCap > 0 && used >= monthlyCap) {
                                                    if (!stop.getAndSet(true)) synchronized (errors) { errors.put("Monthly Google lookup cap reached (" + used + "/" + monthlyCap + "). Planned with what was found."); }
                                                    return;
                                                }
                                                prefs().edit().putInt(monthKey(), used + 1).apply();
                                            }
                                            JSONObject body = new JSONObject();
                                            body.put("textQuery", job.getString("q"));
                                            body.put("includedType", "gas_station");
                                            body.put("pageSize", 20);
                                            body.put("searchAlongRouteParameters", new JSONObject().put("polyline",
                                                    new JSONObject().put("encodedPolyline", job.getString("polyline"))));
                                            body.put("routingParameters", new JSONObject().put("origin",
                                                    new JSONObject().put("latitude", job.getDouble("lat")).put("longitude", job.getDouble("lng"))));
                                            if (token != null) body.put("pageToken", token);
                                            try {
                                                JSONObject r = new JSONObject(googlePost(PLACES_URL, apiKey, ALONG_MASK, body.toString(), "Google Places"));
                                                r.put("job", i);
                                                synchronized (results) { results.put(r); }
                                                token = r.optString("nextPageToken", null);
                                                if (token == null || token.length() == 0) break;
                                                Thread.sleep(400);
                                            } catch (Exception e) {
                                                synchronized (errors) { errors.put(job.getString("q") + ": " + e.getMessage()); }
                                                if (String.valueOf(e.getMessage()).contains(" 40")) stop.set(true);
                                                break;
                                            }
                                        }
                                    } catch (Exception e) { synchronized (errors) { errors.put(String.valueOf(e)); } }
                                    finally { js("window.onNativeProgress&&onNativeProgress(" + reqId + "," + done.incrementAndGet() + "," + n + ")"); }
                                }
                            });
                        }
                        pool.shutdown();
                        pool.awaitTermination(5, java.util.concurrent.TimeUnit.MINUTES);
                    } catch (Exception e) { errors.put(String.valueOf(e)); }
                    try {
                        out.put("results", results);
                        out.put("errors", errors);
                        out.put("calls", prefs().getInt(monthKey(), 0));
                    } catch (Exception ignored) { }
                    reply(reqId, out);
                }
            }).start();
        }

        // ---- small key/value store (saved searches, speed limits, routes, saved trips) ----
        // What cost a Google lookup (Places searches, routes, stations along a route), your saved trips and the recall model's
        // setup stay in the app's storage; everything else can be fetched again, so it lives in the app's cache.
        private java.io.File kvDir(String ns, boolean storage) {
            return new java.io.File(new java.io.File(storage ? getFilesDir() : getCacheDir(), "kv"), ns.replaceAll("[^a-z0-9_-]", "_"));
        }
        private java.io.File kvFile(String ns, String key) throws Exception {
            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-1");
            byte[] h = md.digest(key.getBytes("UTF-8"));
            StringBuilder sb = new StringBuilder();
            for (byte x : h) sb.append(String.format("%02x", x));
            boolean storage = KV_STORAGE.contains(ns);
            java.io.File dir = kvDir(ns, storage);
            if (!dir.exists()) dir.mkdirs();
            java.io.File f = new java.io.File(dir, sb.toString());
            if (!storage && !f.exists()) {                 // written by an older version, in storage: moved to the cache
                java.io.File old = new java.io.File(kvDir(ns, true), sb.toString());
                if (old.exists() && !old.renameTo(f)) old.delete();
            }
            return f;
        }

        private boolean portableNamespace(String ns) {
            return "stationstore".equals(ns) || "pricehistory".equals(ns) || "traffic".equals(ns);
        }

        private void importPortableRecord(String ns, File file, String value) throws Exception {
            if (!file.exists()) {
                KVStore.write(file, value, true);
                return;
            }
            // Rows and columns index the station cells. Combining them makes imported
            // cells discoverable even when the receiving device already has a cache.
            if (!"stationstore".equals(ns)) return;
            JSONObject saved = new JSONObject(readAll(new java.io.FileInputStream(file)));
            JSONObject incoming = new JSONObject(value);
            if (!(saved.opt("v") instanceof JSONArray) || !(incoming.opt("v") instanceof JSONArray)) return;
            JSONArray existing = saved.getJSONArray("v"), added = incoming.getJSONArray("v");
            java.util.LinkedHashSet<Integer> cells = new java.util.LinkedHashSet<>();
            for (JSONArray list : new JSONArray[]{existing, added}) {
                for (int i = 0; i < list.length(); i++) {
                    Object cell = list.get(i);
                    if (!(cell instanceof Number)) return;
                    int n = ((Number) cell).intValue();
                    if (n < 0 || n > 2500 || ((Number) cell).doubleValue() != n) return;
                    cells.add(n);
                }
            }
            if (cells.size() > existing.length()) {
                saved.put("v", new JSONArray(cells));
                KVStore.write(file, saved.toString(), true);
            }
        }

        @JavascriptInterface
        public void portableRecords(final int id, final String ns, final String incoming) {
            new Thread(() -> {
                JSONObject result = new JSONObject();
                try {
                    if (!portableNamespace(ns)) throw new IllegalArgumentException("Unknown data type");
                    JSONObject records = incoming.isEmpty() ? new JSONObject() : new JSONObject(incoming);
                    if (!incoming.isEmpty()) {
                        for (java.util.Iterator<String> keys = records.keys(); keys.hasNext();) {
                            String name = keys.next();
                            if (!name.matches("[a-f0-9]{40}")) throw new IllegalArgumentException("Invalid record name");
                            JSONObject envelope = new JSONObject(records.getString(name));
                            if (!envelope.has("v") || !envelope.has("t")) throw new IllegalArgumentException("Invalid record");
                        }
                    }
                    synchronized (MainActivity.this) {
                        File dir = kvDir(ns, KV_STORAGE.contains(ns));
                        if (incoming.isEmpty()) {
                            File[] files = dir.listFiles();
                            long size = 0;
                            if (files != null) for (File file : files) {
                                if (!file.isFile() || !file.getName().matches("[a-f0-9]{40}")) continue;
                                size += file.length();
                                if (size > 6000000) throw new java.io.IOException("Use a full backup for large caches");
                                records.put(file.getName(), readAll(new java.io.FileInputStream(file)));
                            }
                            result.put("records", records);
                        } else {
                            if (!dir.exists()) dir.mkdirs();
                            for (java.util.Iterator<String> keys = records.keys(); keys.hasNext();) {
                                String name = keys.next();
                                File file = new File(dir, name);
                                importPortableRecord(ns, file, records.getString(name));
                            }
                        }
                    }
                } catch (Exception e) {
                    try { result.put("error", incoming.isEmpty() ? "Could not export " + ns + ". For large caches, use a full backup." : "Could not import " + ns); } catch (Exception ignored) { }
                }
                reply(id, result);
            }).start();
        }

        @JavascriptInterface
        public void exportPortable(final int id, final String name, final String contents) {
            main.post(() -> {
                if (exportDataReq >= 0) { js("window.onNativeResult&&onNativeResult(" + id + ",{error:'Export already open'})"); return; }
                if (contents.length() > 6500000) { js("window.onNativeResult&&onNativeResult(" + id + ",{error:'Export too large. Choose fewer data types or use a full backup.'})"); return; }
                exportDataReq = id;
                exportDataText = contents;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("application/json");
                intent.putExtra(Intent.EXTRA_TITLE, name);
                try { startActivityForResult(intent, EXPORT_DATA); }
                catch (Exception e) {
                    exportDataReq = -1;
                    exportDataText = null;
                    js("window.onNativeResult&&onNativeResult(" + id + ",{error:'File picker unavailable'})");
                }
            });
        }

        @JavascriptInterface
        public String kvGet(String ns, String key) {
            try {
                java.io.File f = kvFile(ns, key);
                if (!f.exists()) return "";
                if("trips".equals(ns)&&key.startsWith("trip|")&&f.length()==0)js("window.FLog&&FLog.error('storage','Empty saved-trip record on disk')");
                return readAll(new java.io.FileInputStream(f));
            } catch (Exception e) { return ""; }
        }

        @JavascriptInterface
        public boolean kvPut(String ns, String key, String value) {
            synchronized (MainActivity.this) {
                long started=android.os.SystemClock.elapsedRealtime();
                try {
                    KVStore.write(kvFile(ns,key),value,"trips".equals(ns)||"stationstore".equals(ns));
                    if("trips".equals(ns)&&key.startsWith("trip|"))js("window.FLog&&FLog.debug('storage','Saved-trip record persisted',{chars:"+value.length()+",ms:"+(android.os.SystemClock.elapsedRealtime()-started)+"})");
                    return true;
                }
                catch(Exception e) {
                    android.util.Log.e("GasketStorage","KV write failed: namespace="+ns+", chars="+(value==null?0:value.length())+", error="+e.getClass().getSimpleName());
                    js("window.FLog&&FLog.error('storage','Persistent write failed',{namespace:"+JSONObject.quote(ns)+",chars:"+(value==null?0:value.length())+",error:"+JSONObject.quote(e.getClass().getSimpleName())+"})");
                    return false;
                }
            }
        }

        @JavascriptInterface
        public int kvClear(String ns) {
            int n = 0;
            for (boolean storage : new boolean[] { true, false }) {
                java.io.File[] fs = kvDir(ns, storage).listFiles();
                if (fs != null) for (java.io.File f : fs) if (f.delete()) n++;
            }
            return n;
        }

        @JavascriptInterface
        public String loadSettings() { return prefs().getString("settings", ""); }

        @JavascriptInterface
        public void saveSettings(String json) { prefs().edit().putString("settings", json).apply(); }

        @JavascriptInterface
        public String loadCache() { return prefs().getString("cache", ""); }

        @JavascriptInterface
        public void saveCache(String json) { prefs().edit().putString("cache", json).apply(); }

        @JavascriptInterface
        public int callsThisMonth() { return prefs().getInt(monthKey(), 0); }

        @JavascriptInterface
        public String certFingerprint() { return certSha1(); }

        @JavascriptInterface
        public String packageName() { return getPackageName(); }

        /** Runs assets/<key>_worker.js inside that chain's own site page. argsJson is built by the app. */
        @JavascriptInterface
        public void siteSearch(final String key, final int reqId, final String argsJson) {
            main.post(new Runnable() {
                public void run() {
                    SiteWorker w = ensureWorker(key);
                    if (w == null) return;
                    String script = asset(key + "_worker.js");
                    if (script.length() == 0) return;
                    String args, url = null;
                    try {
                        JSONObject a = new JSONObject(argsJson);
                        args = a.toString();
                        url = a.optString("url", null);
                    } catch (Exception e) { return; }
                    String call = "(" + script + ")(" + reqId + "," + args + ")";
                    if (url != null && url.length() > 0) {
                        // only Google Maps directions links may be opened this way
                        if (!url.startsWith("https://www.google.com/maps/dir/")) return;
                        w.loadAndRun(url, call);
                    } else w.run(call);
                }
            });
        }

        /** Read NHTSA's recall lookup for a VIN, or Tire Rack's tire pages, in the background, the way the price sites are read. The page does its own
         *  checks as in any browser; if it shows one (blocked), the reply says so and nothing more is tried. */
        @JavascriptInterface
        public void siteRead(final int reqId, final String key, final String argsJson) {
            main.post(new Runnable() {
                public void run() {
                    SiteWorker w = ensureWorker(key);
                    boolean braveReader = "brave".equals(key) || key.matches("bravefeature[1-3]");
                    String script = w != null ? asset((isGasWorker(key) ? "gasweb" : isOemVin(key) ? "oemvin" : braveReader ? "brave" : key) + "_worker.js") : "";
                    if ("restmaps".equals(key) && script.length() > 0) script = "async function(reqId,args){\n" + asset("web/restmaps.js") + "\nreturn (" + script + ")(reqId,args);}";
                    if (braveReader && script.length() > 0) script = "async function(reqId,args){\n" + asset("web/trims.js") + "\nreturn (" + script + ")(reqId,args);}";
                    boolean gasDiscovery = false, gasBatch = false;
                    try { JSONObject a = new JSONObject(argsJson); gasDiscovery = "discover".equals(a.optString("mode")); gasBatch = gasDiscovery && a.has("areas"); } catch (Exception ignored) { }
                    // Several areas on one page: the batch runner around the single-area reader (regular discovery only).
                    if (isGasWorker(key) && gasBatch && script.length() > 0) script = asset("gasbatch_worker.js").replace("/*GASKET_ONE_AREA_READER*/", script);
                    // Only saved-station refresh needs the application matcher; discovery has no target list.
                    if (isGasWorker(key) && !gasDiscovery && script.length() > 0) script = "async function(reqId,args){\n" + asset("web/pricing.js") + "\n" + asset("web/keylessgas.js") + "\nreturn (" + script + ")(reqId,args);}";
                    String url;
                    try { url = new JSONObject(argsJson).optString("url", ""); } catch (Exception e) { url = ""; }
                    // only these pages may be read this way
                    boolean ok = ("nhtsa".equals(key) && url.startsWith("https://www.nhtsa.gov/recalls?vymm="))
                            || ("walmart".equals(key) && url.equals("https://www.walmart.com/store-finder"))
                            || ("murphy".equals(key) && url.equals("https://service.murphydriverewards.com/mapmodule/"))
                            || (braveReader && (url.startsWith("https://search.brave.com/search?") || url.startsWith("https://search.brave.com/ask?")))
                            || ("tirerack".equals(key) && url.startsWith("https://www.tirerack.com/tires/"))
                            || ("tesla".equals(key) && url.equals("https://www.tesla.com/findus"))
                            || ("chargepoint".equals(key) && url.matches("https://driver\\.chargepoint\\.com/stations/[0-9]{4,12}"))
                            || ("xom".equals(key) && url.equals("https://www.exxonmobilfuels.com/en"))
                            || ("toyotaparts".equals(key) && url.equals("https://autoparts.toyota.com/"))
                            || ("lexusparts".equals(key) && url.equals("https://parts.lexus.com/"))
                            || ("subaruparts".equals(key) && url.equals("https://parts.subaru.com/"))
                            || ("kiaparts".equals(key) && url.equals("https://parts.kia.com/"))
                            || ("mazdaparts".equals(key) && url.equals("https://parts.mazdausa.com/"))
                            || ("audiparts".equals(key) && url.equals("https://parts.audiusa.com/"))
                            || ("campendium".equals(key) && url.startsWith("https://maps.campendium.com/?"))
                            || ("traffic".equals(key) && url.equals("https://www.google.com/maps"))
                            || ("restmaps".equals(key) && (url.startsWith("https://www.google.com/maps/search/?api=1&query=") || restMapsPlaceUrl(url)
                                    || url.matches("https://www\\.google\\.com/maps/search/rest\\+area/@-?\\d{1,2}\\.\\d{1,8},-?\\d{1,3}\\.\\d{1,8},15z\\?hl=en")))
                            || (isGasWorker(key) && url.startsWith("https://www.google.com/maps/search/gas+stations/@"));
                    if (w == null || script.length() == 0 || !ok || verifying == w) {
                        js("window.onNativeResult&&onNativeResult(" + reqId + ",{error:'Not available.'})");
                        return;
                    }
                    if (w.readReq >= 0) w.finishRead(w.readReq, "{\"error\":\"Lookup replaced by another request\",\"code\":\"cancelled\"}");
                    w.readReq = reqId; w.readerDispatched = false; w.nhtsaRecovered = false;
                    w.leanGasResources = true; w.retriedGasResources = false; w.partialGasStores = null;
                    w.gasReadStarted = System.nanoTime() / 1000000L; w.gasRetryAt = 0; w.gasFirstStop = ""; w.gasFirstRows = 0;
                    try { w.gasRequestedGrade = new JSONObject(argsJson).optString("grade", "regular"); } catch (Exception ignored) { w.gasRequestedGrade = "regular"; }
                    for (int i = 0; i < 4; i++) w.omittedGasResources.set(i, 0);
                    // once per page load (the page keeps a flag; a reload clears it and gets the reader again)
                    w.readCall = "if(window.__gasketRead!==" + reqId + "){window.__gasketRead=" + reqId + ";Promise.resolve((" + script + ")(" + reqId + "," + argsJson + ")).catch(function(){GasketSite.result(" + reqId + ",JSON.stringify({error:'Page reader failed',code:'reader'}));});}";
                    w.gasTargetUrl = url; w.gasBatchRead = isGasWorker(key) && gasBatch;
                    boolean reuseGas = false;
                    if (isGasWorker(key) && w.gasCommandReady && w.ready) try {
                        JSONObject arguments = new JSONObject(argsJson);
                        reuseGas = "discover".equals(arguments.optString("mode")) && "regular".equals(arguments.optString("grade","regular")) && !"scroll".equals(arguments.optString("searchMethod"));
                        if (reuseGas) {
                            arguments.put("reuseCommands",true);
                            w.readCall = "if(window.__gasketRead!==" + reqId + "){window.__gasketRead=" + reqId + ";Promise.resolve((" + script + ")(" + reqId + "," + arguments.toString() + ")).catch(function(){GasketSite.result(" + reqId + ",JSON.stringify({error:'Page reader failed',code:'reader'}));});}";
                        }
                    } catch (Exception ignored) { reuseGas = false; }
                    w.gasCommandReusing = reuseGas;
                    w.queue.clear();
                    // Picker steps share the same page and cookies. Reuse it instead of racing same-URL reload callbacks.
                    if (reuseGas || (("tirerack".equals(key) || "xom".equals(key) || isOemVin(key)) && w.ready && url.equals(w.view.getUrl()))) w.runRead();
                    else { w.ready = false; w.view.loadUrl(url); }
                    // and if the page never says it's drawn or finished, start the reader anyway after a few seconds
                    final SiteWorker fw = w; final int fr = reqId;
                    fw.readDeadline = new Runnable() {
                        public void run() {
                            if (fw.readReq != fr) return;
                            String detail = "";
                            if ("xom".equals(key) || isGasWorker(key)) {
                                // No query, cookies or credentials: distinguish a redirect from a stalled API reader.
                                String at = fw.view == null ? "" : String.valueOf(fw.view.getUrl());
                                String page = at.split("[?#]", 2)[0];
                                detail = ",\"detail\":{\"readerDispatched\":" + fw.readerDispatched + ",\"page\":" + q(page) + "}";
                            }
                            fw.finishRead(fr, "{\"error\":\"Site lookup timed out\",\"code\":\"timeout\"" + detail + "}");
                            fw.ready = false; if (fw.view != null) fw.view.stopLoading();
                        }
                    };
                    boolean discoveryRead = false;
                    try {
                        JSONObject arguments = new JSONObject(argsJson);
                        discoveryRead = "discover".equals(arguments.optString("mode"));
                    } catch (Exception ignored) { }
                    main.postDelayed(fw.readDeadline, braveReader ? 150000 : "restmaps".equals(key) ? 35000 : "campendium".equals(key) ? 60000 : "xom".equals(key) || isOemVin(key) ? 35000 : "tirerack".equals(key) ? 75000 : isGasWorker(key) ? (discoveryRead ? 210000 : 40000) : "nhtsa".equals(key) ? 120000 : 90000);
                    if (isGasWorker(key) && discoveryRead) main.postDelayed(new Runnable() {
                        // A discovery page whose reader never started (the page never reached Maps) is a lost read:
                        // free the lane after 60 s instead of holding it to the 210 s deadline (0.0.530 log: every second
                        // read on a lane sat out the full deadline). Say where the page was, without query or cookies.
                        public void run() {
                            if (fw.readReq != fr || fw.readerDispatched || verifying == fw) return;
                            String at = fw.view == null ? "" : String.valueOf(fw.view.getUrl());
                            fw.finishRead(fr, "{\"error\":\"Page never started reading\",\"code\":\"timeout\",\"detail\":{\"readerDispatched\":false,\"page\":" + q(at.split("[?#]", 2)[0]) + "}}");
                            fw.ready = false; if (fw.view != null) fw.view.stopLoading();
                        }
                    }, 60000);
                    main.postDelayed(new Runnable() {
                        public void run() {
                            if (fw.view == null) return;
                            String at = fw.view.getUrl();
                            if (fw.readReq == fr && (verifying != fw || "brave".equals(fw.key)) && at != null && at.startsWith(fw.origin)) fw.runRead();
                        }
                    }, 5000);
                }
            });
        }

        /** Cancel only price readers; late results are ignored by SiteBridge. */
        @JavascriptInterface
        public void cancelSiteRead(final String key) {
            main.post(new Runnable() { public void run() {
                SiteWorker w = workers.get(key);
                if (w == null || w.view == null || w.readReq < 0 || verifying == w || w.showReq >= 0) return;
                w.view.stopLoading();
                w.finishRead(w.readReq, "{\"cancelled\":true}");
                w.ready = false;
                // Explicit cancellation releases the abandoned document immediately.
                w.queue.clear(); w.releaseIfIdle();
            }});
        }

        /** Open a page for the user to see (NHTSA's recall lookup for a VIN) and read its answer; replies via onSiteResult. */
        @JavascriptInterface
        public void siteShow(final int reqId, final String key, final String argsJson) {
            main.post(new Runnable() {
                public void run() {
                    SiteWorker w = ensureWorker(key);
                    String script = w != null ? asset(key + "_worker.js") : "";
                    if ("brave".equals(key) && script.length() > 0) script = "async function(reqId,args){\n" + asset("web/trims.js") + "\nreturn (" + script + ")(reqId,args);}";
                    String url;
                    try { url = new JSONObject(argsJson).optString("url", ""); } catch (Exception e) { url = ""; }
                    // only NHTSA's recall page and Brave Search may be opened this way
                    boolean ok = ("nhtsa".equals(key) && url.startsWith("https://www.nhtsa.gov/recalls?vymm="))
                            || ("brave".equals(key) && (url.startsWith("https://search.brave.com/search?") || url.startsWith("https://search.brave.com/ask?")));
                    if (w == null || script.length() == 0 || !ok) {
                        js("window.onNativeResult&&onNativeResult(" + reqId + ",{error:'Not available.'})");
                        return;
                    }
                    if (verifying != null) endVerify();
                    startShow(w, reqId, url, "(" + script + ")(" + reqId + "," + argsJson + ")");
                }
            });
        }

        @JavascriptInterface
        public void restMapsChoose(final int reqId, final String argsJson) {
            main.post(() -> {
                try {
                    JSONObject args = new JSONObject(argsJson);
                    double lat = args.getDouble("lat"), lng = args.getDouble("lng");
                    if (Double.isNaN(lat) || Double.isNaN(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Exception("Invalid coordinates");
                    if (verifying != null) { js("window.onNativeResult&&onNativeResult(" + reqId + ",{error:'Close the current website first.'})"); return; }
                    SiteWorker picker = ensureWorker("restmapschoose");
                    if (picker == null) throw new Exception("Maps picker unavailable");
                    // the raw coordinates' page, then its Nearby button with the keywords (assets/restmaps_pick.js)
                    String q = args.optString("query", "rest area").replaceAll("[^A-Za-z0-9 ]", " ").trim();
                    if (q.isEmpty() || q.length() > 40) q = "rest area";
                    String url = String.format(Locale.US, "https://www.google.com/maps/search/%.6f,%.6f?hl=en", lat, lng);
                    startShow(picker, reqId, url, "(" + asset("restmaps_pick.js") + ")(" + JSONObject.quote(q) + "," + reqId + ")");
                    wmDone.setText("Done — use selected place");
                } catch (Exception e) {
                    js("window.onNativeResult&&onNativeResult(" + reqId + ",{error:'Could not open Maps selection.'})");
                }
            });
        }

        /** Bring the in-flight Brave reader forward without restarting the query. */
        @JavascriptInterface
        public void siteWatchBrave(final String url) {
            main.post(() -> {
                SiteWorker w = workers.get("brave");
                if (verifying != null || w == null || w.view == null || w.readReq < 0 || !url.equals(w.gasTargetUrl)) return;
                verifying = w;
                showMargins(w, true);
                wmDone.setText("Back to Gasket");
                web.setVisibility(View.INVISIBLE);
                wmDone.setVisibility(View.VISIBLE);
                w.view.bringToFront();
                wmDone.bringToFront();
            });
        }

        @JavascriptInterface
        public void siteVerify(final String key) {
            main.post(new Runnable() {
                public void run() {
                    SiteWorker w = ensureWorker(key);
                    if (w != null) startVerify(w);
                }
            });
        }

        @JavascriptInterface
        public void locate() {
            main.post(new Runnable() { public void run() { startLocation(); } });
        }

        @JavascriptInterface
        public void haptic() {
            main.post(new Runnable() {
                public void run() { web.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY); }
            });
        }

        /** A light tick, for each step of the fuel gauge and the buffer / detour sliders (the only haptics for now). */
        @JavascriptInterface
        public void tick() {
            main.post(new Runnable() {
                public void run() { web.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK); }
            });
        }

        @JavascriptInterface
        public void setStatusBarDark(final boolean darkUi) {
            main.post(new Runnable() { public void run() { applyBarIconColors(); } });
        }

        /** Put text on the clipboard (e.g. your VIN before opening a site that asks for it). */
        @JavascriptInterface
        public void copyText(final String text) {
            main.post(new Runnable() {
                public void run() {
                    try {
                        android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                        if (cm != null) cm.setPrimaryClip(android.content.ClipData.newPlainText("VIN", text));
                    } catch (Exception ignored) { }
                }
            });
        }

        @JavascriptInterface
        public void openUrl(final String url) {
            main.post(new Runnable() { public void run() { openExternal(url); } });
        }

        /** Google Maps turn-by-turn; falls back to the browser version of Maps. */
        @JavascriptInterface
        public void navigate(final double lat, final double lng, final String placeId, final String name) {
            main.post(new Runnable() {
                public void run() {
                    String url = "https://www.google.com/maps/dir/?api=1&travelmode=driving&dir_action=navigate"
                            + "&destination=" + lat + "," + lng
                            + (placeId != null && placeId.length() > 0 ? "&destination_place_id=" + Uri.encode(placeId) : "");
                    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    i.setPackage("com.google.android.apps.maps");
                    try {
                        startActivity(i);
                    } catch (ActivityNotFoundException e) {
                        openExternal(url);
                    }
                }
            });
        }

        /** Any installed maps app (Organic Maps, CoMaps, OsmAnd, Magic Earth...). */
        @JavascriptInterface
        public void openInOtherApp(final double lat, final double lng, final String name) {
            main.post(new Runnable() {
                public void run() {
                    openExternal("geo:" + lat + "," + lng + "?q=" + lat + "," + lng + "(" + Uri.encode(name) + ")");
                }
            });
        }

        /**
         * Runs one Text Search per query string inside the bounding box, in a background thread.
         * Calls window.onSearchResult(reqId, {places:[...], errors:[...], calls:n}).
         */
        @JavascriptInterface
        public void fetchStationCell(final int reqId, final String given, final String boundsJson, final int monthlyCap) {
            final String apiKey = keyVault().use(given, "apiKey");
            new Thread(() -> {
                JSONObject out=new JSONObject();JSONArray places=new JSONArray();
                try {
                    JSONArray b=new JSONArray(boundsJson);double south=b.getDouble(0),west=b.getDouble(1),north=b.getDouble(2),east=b.getDouble(3);
                    if(b.length()!=4||!Double.isFinite(south)||!Double.isFinite(west)||!Double.isFinite(north)||!Double.isFinite(east)||south < -85.1||north>85.1||west < -180||east>180||south>=north||west>=east||(north-south)*69>11||(east-west)*69.17*Math.cos((south+north)*Math.PI/360)>11)throw new Exception("Invalid station cell");
                    String token=null;boolean complete=false;
                    for(int page=0;page<3;page++) {
                        synchronized(MainActivity.this){int used=prefs().getInt(monthKey(),0);if(monthlyCap>0&&used>=monthlyCap)throw new Exception("Monthly Places cap reached; remembered stations retained");prefs().edit().putInt(monthKey(),used+1).apply();}
                        JSONObject r=new JSONObject(placesSearch(apiKey,"gas stations",south,west,north,east,token));JSONArray a=r.optJSONArray("places");if(a!=null)for(int i=0;i<a.length();i++)places.put(a.getJSONObject(i));
                        token=r.optString("nextPageToken","");if(token.isEmpty()){complete=true;break;}
                    }
                    out.put("complete",complete);
                }catch(Exception e){try{out.put("error",String.valueOf(e.getMessage()));out.put("complete",false);}catch(Exception ignored){}}
                try{out.put("places",places);out.put("calls",prefs().getInt(monthKey(),0));}catch(Exception ignored){}reply(reqId,out);
            }).start();
        }
        @JavascriptInterface
        public void search(final int reqId, final String given, final String queriesJson,
                           final double minLat, final double minLng, final double maxLat, final double maxLng,
                           final int monthlyCap) {
            final String apiKey = keyVault().use(given, "apiKey");
            new Thread(new Runnable() {
                public void run() {
                    JSONObject out = new JSONObject();
                    final JSONArray places = new JSONArray();
                    final JSONArray errors = new JSONArray();
                    try {
                        final JSONArray queries = new JSONArray(queriesJson);
                        final java.util.concurrent.atomic.AtomicBoolean stop = new java.util.concurrent.atomic.AtomicBoolean(false);
                        // one lookup per brand, all at once
                        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(Math.max(1, Math.min(6, queries.length())));
                        for (int ii = 0; ii < queries.length(); ii++) {
                            final String text = queries.getString(ii);
                            pool.execute(new Runnable() {
                                public void run() {
                                    if (stop.get()) return;
                                    synchronized (MainActivity.this) {
                                        int used = prefs().getInt(monthKey(), 0);
                                        if (monthlyCap > 0 && used >= monthlyCap) {
                                            if (!stop.getAndSet(true)) synchronized (errors) { errors.put("Monthly API-call cap reached (" + used + "/" + monthlyCap
                                                    + "). Showing cached prices. Raise the cap in Settings if you accept possible charges."); }
                                            return;
                                        }
                                        prefs().edit().putInt(monthKey(), used + 1).apply();
                                    }
                                    try {
                                        JSONObject r = new JSONObject(placesSearch(apiKey, text, minLat, minLng, maxLat, maxLng));
                                        JSONArray arr = r.optJSONArray("places");
                                        if (arr != null) for (int k = 0; k < arr.length(); k++) {
                                            JSONObject p = arr.getJSONObject(k);
                                            p.put("_query", text);
                                            synchronized (places) { places.put(p); }
                                        }
                                    } catch (Exception e) {
                                        synchronized (errors) { errors.put(text + ": " + e.getMessage()); }
                                        if (String.valueOf(e.getMessage()).contains(" 40")) stop.set(true); // bad key / not enabled: don't burn calls
                                    }
                                }
                            });
                        }
                        pool.shutdown();
                        pool.awaitTermination(2, java.util.concurrent.TimeUnit.MINUTES);
                        out.put("places", places);
                        out.put("errors", errors);
                        out.put("calls", prefs().getInt(monthKey(), 0));
                    } catch (Exception e) {
                        try { out.put("places", places); out.put("errors", errors.put(String.valueOf(e))); } catch (Exception ignored) { }
                    }
                    js("window.onSearchResult&&onSearchResult(" + reqId + "," + out.toString() + ")");
                }
            }).start();
        }
    }
}
