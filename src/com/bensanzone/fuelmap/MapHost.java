package com.bensanzone.fuelmap;

import android.app.Activity;
import android.view.View;

/** A native base map drawn under the app's page (0.0.582). Only the Google build has one (GoogleMapHost, in
 *  flavors/google); the Libre build and a phone without Google Play services get null and keep OpenStreetMap
 *  tiles in the page. The page's Leaflet map stays on top for touch, markers and lines; the host only follows
 *  its camera. All methods run on the main thread. */
interface MapHost {
    View view();
    /** Center and zoom in Leaflet's terms (256 px tiles, CSS px = dp); ms > 0 animates. */
    void camera(double lat, double lng, float zoom, int ms);
    /** Space kept clear for the page's own bars, in px; the Google logo sits inside it. */
    void padding(int left, int top, int right, int bottom);
    void dark(boolean dark);
    void start();
    void resume();
    void pause();
    void stop();
    void lowMemory();
    void destroy();

    final class Factory {
        private Factory() { }
        /** The Google build's host, or null (Libre build, or Google Play services missing or out of date). */
        static MapHost create(Activity a, boolean dark) {
            try {
                Class<?> c = Class.forName("com.bensanzone.fuelmap.GoogleMapHost");
                return (MapHost) c.getMethod("create", Activity.class, boolean.class).invoke(null, a, dark);
            } catch (ClassNotFoundException e) {
                return null;
            } catch (Throwable e) {
                android.util.Log.w("Gasket", "Google map unavailable", e);
                return null;
            }
        }
    }
}
