package com.bensanzone.fuelmap;

import android.app.Activity;
import android.view.View;

/** A native base map drawn under the app's page (0.0.582). Only the Google build has one (GoogleMapHost, in
 *  flavors/google); the Libre build and a phone without Google Play services get null and keep OpenStreetMap
 *  tiles in the page. The page's Leaflet map stays on top for taps and draws nothing the host can draw itself; since
 *  0.0.593 drags and pinches over the map are handed to the host (MainActivity.onWebTouch), which reports where they
 *  left it so the page can follow. All methods run on the main thread. */
interface MapHost {
    /** Gestures on the native map itself (0.0.593). */
    interface Listener {
        /** A drag, fling or pinch started moving the native map. */
        void moveStarted();
        /** The native map stopped after such a gesture: its camera target (padded center) and zoom. */
        void idle(double lat, double lng, float zoom);
        /** 0.0.599: the native map is still moving under a finger (every frame; the listener throttles). */
        void moving(double lat, double lng, float zoom);
    }
    View view();
    void listen(Listener l);
    /** True when the native map is made and showing, so a gesture can be handed to it. */
    boolean touchable();
    /** Center and zoom in Leaflet's terms (256 px tiles, CSS px = dp); ms > 0 animates. */
    void camera(double lat, double lng, float zoom, int ms);
    /** Space kept clear for the page's own bars, in px; the Google logo sits inside it. */
    void padding(int left, int top, int right, int bottom);
    void dark(boolean dark);
    /** The page's labels, dots, lines and areas as the native map's own objects (0.0.587, assets/web/gmirror.js), so
     *  they move with it. prepareOverlay runs on any thread (parses the message, decodes its pictures);
     *  applyOverlay on the main thread. */
    Object prepareOverlay(String json) throws Exception;
    void applyOverlay(Object prepared);
    void start();
    void resume();
    void pause();
    void stop();
    void lowMemory();
    void destroy();

    final class Factory {
        private Factory() { }
        /** Why the page has or hasn't a native map, for the debug log (Bridge.gmapStatus). */
        static volatile String status = "not started";
        /** The Google build's host, or null (Libre build, or Google Play services missing or out of date). */
        static MapHost create(Activity a, boolean dark) {
            try {
                Class<?> c = Class.forName("com.bensanzone.fuelmap.GoogleMapHost");
                // getDeclaredMethod: 0.0.582/583 used getMethod, which only finds public methods, so the Google build
                // never made its map and silently kept OpenStreetMap.
                java.lang.reflect.Method m = c.getDeclaredMethod("create", Activity.class, boolean.class);
                m.setAccessible(true);
                MapHost h = (MapHost) m.invoke(null, a, dark);
                if (h != null) status = "Google map created";
                return h;
            } catch (ClassNotFoundException e) {
                status = "Libre build (OpenStreetMap only)";
                return null;
            } catch (Throwable e) {
                Throwable cause = e instanceof java.lang.reflect.InvocationTargetException && e.getCause() != null ? e.getCause() : e;
                status = "Google map failed to start: " + cause;
                android.util.Log.w("Gasket", "Google map unavailable", cause);
                return null;
            }
        }
    }
}
