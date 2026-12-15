package com.bensanzone.fuelmap;

import android.app.Activity;
import android.view.View;

import com.google.android.gms.common.ConnectionResult;
import com.google.android.gms.common.GoogleApiAvailability;
import com.google.android.gms.maps.CameraUpdate;
import com.google.android.gms.maps.CameraUpdateFactory;
import com.google.android.gms.maps.GoogleMap;
import com.google.android.gms.maps.GoogleMapOptions;
import com.google.android.gms.maps.MapView;
import com.google.android.gms.maps.model.CameraPosition;
import com.google.android.gms.maps.model.LatLng;
import com.google.android.gms.maps.model.MapColorScheme;

/** Google build only: Google's native map (Maps SDK for Android) as the base map under the page. It takes no
 *  touches; the page's Leaflet map handles gestures and tells it where to look. Like Amidst's Google build, the
 *  key is the manifest's com.google.android.geo.API_KEY, written in at build time and never in the repository. */
final class GoogleMapHost implements MapHost {
    private final MapView view;
    private GoogleMap map;
    private boolean dark, destroyed;
    private CameraPosition pending;
    private int pendingMs;
    private int[] pad = {0, 0, 0, 0};

    public static MapHost create(Activity a, boolean dark) {
        GoogleApiAvailability g = GoogleApiAvailability.getInstance();
        int code = g.isGooglePlayServicesAvailable(a);
        if (code != ConnectionResult.SUCCESS) {
            MapHost.Factory.status = "Google Play services unavailable: " + g.getErrorString(code) + " (" + code + ")";
            return null;
        }
        GoogleMapOptions o = new GoogleMapOptions().compassEnabled(false).zoomControlsEnabled(false).mapToolbarEnabled(false)
                .rotateGesturesEnabled(false).tiltGesturesEnabled(false).scrollGesturesEnabled(false).zoomGesturesEnabled(false)
                .minZoomPreference(2f).maxZoomPreference(21f);
        return new GoogleMapHost(new MapView(a, o), dark);
    }

    private GoogleMapHost(MapView v, boolean dark) {
        view = v;
        this.dark = dark;
        view.setClickable(false);
        view.setFocusable(false);
        view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        view.onCreate(null);
        view.getMapAsync(m -> {
            if (destroyed) return;
            map = m;
            m.getUiSettings().setAllGesturesEnabled(false);
            m.getUiSettings().setMapToolbarEnabled(false);
            m.getUiSettings().setIndoorLevelPickerEnabled(false);
            m.setIndoorEnabled(false);
            m.setMapColorScheme(this.dark ? MapColorScheme.DARK : MapColorScheme.LIGHT);
            m.setPadding(pad[0], pad[1], pad[2], pad[3]);
            if (pending != null) { move(pending, pendingMs); pending = null; }
            MapHost.Factory.status = "Google map ready";
            // Fires once the first tiles are drawn. A rejected key still draws a blank map, so this alone doesn't
            // prove the key works; Android's log says "Authorization failure" then.
            m.setOnMapLoadedCallback(() -> MapHost.Factory.status = "Google map drawn");
        });
    }

    @Override public View view() { return view; }

    @Override public void camera(double lat, double lng, float zoom, int ms) {
        CameraPosition p = new CameraPosition(new LatLng(lat, lng), zoom, 0f, 0f);
        if (map == null) { pending = p; pendingMs = 0; return; }
        move(p, ms);
    }

    private void move(CameraPosition p, int ms) {
        CameraUpdate u = CameraUpdateFactory.newCameraPosition(p);
        if (ms > 0) map.animateCamera(u, ms, null); else map.moveCamera(u);
    }

    @Override public void padding(int left, int top, int right, int bottom) {
        pad = new int[]{left, top, right, bottom};
        if (map != null) map.setPadding(left, top, right, bottom);
    }

    @Override public void dark(boolean d) {
        dark = d;
        if (map != null) map.setMapColorScheme(d ? MapColorScheme.DARK : MapColorScheme.LIGHT);
    }

    @Override public void start() { if (!destroyed) view.onStart(); }
    @Override public void resume() { if (!destroyed) view.onResume(); }
    @Override public void pause() { if (!destroyed) view.onPause(); }
    @Override public void stop() { if (!destroyed) view.onStop(); }
    @Override public void lowMemory() { if (!destroyed) view.onLowMemory(); }
    @Override public void destroy() { if (destroyed) return; destroyed = true; map = null; view.onDestroy(); }
}
