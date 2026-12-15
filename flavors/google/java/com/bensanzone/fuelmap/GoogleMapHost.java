package com.bensanzone.fuelmap;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import android.view.View;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

import com.google.android.gms.common.ConnectionResult;
import com.google.android.gms.common.GoogleApiAvailability;
import com.google.android.gms.maps.CameraUpdate;
import com.google.android.gms.maps.CameraUpdateFactory;
import com.google.android.gms.maps.GoogleMap;
import com.google.android.gms.maps.GoogleMapOptions;
import com.google.android.gms.maps.MapView;
import com.google.android.gms.maps.model.BitmapDescriptor;
import com.google.android.gms.maps.model.BitmapDescriptorFactory;
import com.google.android.gms.maps.model.CameraPosition;
import com.google.android.gms.maps.model.Circle;
import com.google.android.gms.maps.model.CircleOptions;
import com.google.android.gms.maps.model.Dash;
import com.google.android.gms.maps.model.Gap;
import com.google.android.gms.maps.model.JointType;
import com.google.android.gms.maps.model.LatLng;
import com.google.android.gms.maps.model.MapColorScheme;
import com.google.android.gms.maps.model.Marker;
import com.google.android.gms.maps.model.MarkerOptions;
import com.google.android.gms.maps.model.PatternItem;
import com.google.android.gms.maps.model.Polygon;
import com.google.android.gms.maps.model.PolygonOptions;
import com.google.android.gms.maps.model.Polyline;
import com.google.android.gms.maps.model.PolylineOptions;
import com.google.android.gms.maps.model.RoundCap;

/** Google build only: Google's native map (Maps SDK for Android) as the base map under the page. Since 0.0.593 it
 *  takes the drags and pinches MainActivity hands it (taps stay with the page) and reports where they left it; the
 *  page's own moves still tell it where to look. Like Amidst's Google build, the
 *  key is the manifest's com.google.android.geo.API_KEY, written in at build time and never in the repository. */
final class GoogleMapHost implements MapHost {
    private final MapView view;
    private GoogleMap map;
    private boolean dark, destroyed;
    private CameraPosition pending;
    private int pendingMs;
    private int[] pad = {0, 0, 0, 0};
    private Listener listener;
    private boolean userMove;
    // 0.0.587: the page's overlay as native objects (assets/web/gmirror.js), by the page's ids
    private final Map<String, Marker> markers = new HashMap<>();
    private final Map<String, List<Object>> shapes = new HashMap<>();
    private final Map<String, BitmapDescriptor> icons = new HashMap<>();
    private final List<Prepared> waiting = new ArrayList<>();

    private static final class Prepared {
        JSONObject msg;
        final Map<String, Bitmap> pictures = new HashMap<>();
    }

    public static MapHost create(Activity a, boolean dark) {
        GoogleApiAvailability g = GoogleApiAvailability.getInstance();
        int code = g.isGooglePlayServicesAvailable(a);
        if (code != ConnectionResult.SUCCESS) {
            MapHost.Factory.status = "Google Play services unavailable: " + g.getErrorString(code) + " (" + code + ")";
            return null;
        }
        GoogleMapOptions o = new GoogleMapOptions().compassEnabled(false).zoomControlsEnabled(false).mapToolbarEnabled(false)
                .rotateGesturesEnabled(false).tiltGesturesEnabled(false).scrollGesturesEnabled(true).zoomGesturesEnabled(true)
                .minZoomPreference(2f).maxZoomPreference(20f);   // 20: the page's Leaflet maximum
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
            // 0.0.593: drag and pinch (incl. double-tap / two-finger tap zoom) on Google's own map; no rotate or tilt,
            // which the page's map can't show
            m.getUiSettings().setScrollGesturesEnabled(true);
            m.getUiSettings().setZoomGesturesEnabled(true);
            m.getUiSettings().setScrollGesturesEnabledDuringRotateOrZoom(true);
            m.setOnCameraMoveStartedListener(reason -> {
                if (reason != GoogleMap.OnCameraMoveStartedListener.REASON_GESTURE) return;
                userMove = true;
                if (listener != null) listener.moveStarted();
            });
            m.setOnCameraIdleListener(() -> {
                if (!userMove) return;
                userMove = false;
                CameraPosition c = m.getCameraPosition();
                if (listener != null && c != null) listener.idle(c.target.latitude, c.target.longitude, c.zoom);
            });
            // taps on the pictures belong to the page (its hidden copies); never let Google center on a marker
            m.setOnMarkerClickListener(mk -> true);
            m.getUiSettings().setMapToolbarEnabled(false);
            m.getUiSettings().setIndoorLevelPickerEnabled(false);
            m.setIndoorEnabled(false);
            m.setMapColorScheme(this.dark ? MapColorScheme.DARK : MapColorScheme.LIGHT);
            m.setPadding(pad[0], pad[1], pad[2], pad[3]);
            if (pending != null) { move(pending, pendingMs); pending = null; }
            for (Prepared p : waiting) apply(p);
            waiting.clear();
            MapHost.Factory.status = "Google map ready";
            // Fires once the first tiles are drawn. A rejected key still draws a blank map, so this alone doesn't
            // prove the key works; Android's log says "Authorization failure" then.
            m.setOnMapLoadedCallback(() -> MapHost.Factory.status = "Google map drawn");
        });
    }

    @Override public View view() { return view; }
    @Override public void listen(Listener l) { listener = l; }
    @Override public boolean touchable() { return map != null && !destroyed && view.getVisibility() == View.VISIBLE; }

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

    @Override public Object prepareOverlay(String json) throws Exception {
        Prepared p = new Prepared();
        p.msg = new JSONObject(json);
        JSONObject ic = p.msg.optJSONObject("icons");
        if (ic != null) {
            for (Iterator<String> it = ic.keys(); it.hasNext(); ) {
                String k = it.next();
                byte[] b = Base64.decode(ic.getString(k), Base64.DEFAULT);
                Bitmap bm = BitmapFactory.decodeByteArray(b, 0, b.length);
                if (bm != null) p.pictures.put(k, bm);
            }
        }
        return p;
    }

    @Override public void applyOverlay(Object prepared) {
        if (destroyed || !(prepared instanceof Prepared)) return;
        if (map == null) { waiting.add((Prepared) prepared); return; }
        apply((Prepared) prepared);
    }

    private void apply(Prepared p) {
        JSONObject o = p.msg;
        try {
            if (o.optBoolean("reset")) {
                for (Marker m : markers.values()) m.remove();
                for (String id : new ArrayList<>(shapes.keySet())) dropShape(id);
                markers.clear(); icons.clear();
            }
            for (Map.Entry<String, Bitmap> e : p.pictures.entrySet()) icons.put(e.getKey(), BitmapDescriptorFactory.fromBitmap(e.getValue()));
            JSONArray del = o.optJSONArray("del");
            if (del != null) for (int i = 0; i < del.length(); i++) { String id = del.getString(i); dropMarker(id); dropShape(id); }
            JSONArray set = o.optJSONArray("set");
            if (set != null) for (int i = 0; i < set.length(); i++) {
                try { put(set.getJSONObject(i)); } catch (Exception e) { android.util.Log.w("Gasket", "Map overlay item skipped", e); }
            }
            JSONArray drop = o.optJSONArray("drop");
            if (drop != null) for (int i = 0; i < drop.length(); i++) icons.remove(drop.getString(i));
        } catch (Exception e) {
            android.util.Log.w("Gasket", "Map overlay message failed", e);
        }
    }

    private float density() { return view.getResources().getDisplayMetrics().density; }

    private void dropMarker(String id) { Marker m = markers.remove(id); if (m != null) m.remove(); }

    private void dropShape(String id) {
        List<Object> list = shapes.remove(id);
        if (list == null) return;
        for (Object s : list) {
            if (s instanceof Polyline) ((Polyline) s).remove();
            else if (s instanceof Polygon) ((Polygon) s).remove();
            else if (s instanceof Circle) ((Circle) s).remove();
        }
    }

    private static List<LatLng> points(JSONArray flat) throws Exception {
        List<LatLng> out = new ArrayList<>(flat.length() / 2);
        for (int i = 0; i + 1 < flat.length(); i += 2) out.add(new LatLng(flat.getDouble(i), flat.getDouble(i + 1)));
        return out;
    }

    private List<PatternItem> pattern(JSONObject it, float d) {
        JSONArray a = it.optJSONArray("d");
        if (a == null || a.length() == 0) return null;
        List<PatternItem> out = new ArrayList<>();
        for (int i = 0; i < a.length(); i++) {
            float v = (float) Math.max(0.5, a.optDouble(i, 1)) * d;
            out.add(i % 2 == 0 ? new Dash(v) : new Gap(v));
        }
        if (out.size() % 2 == 1) out.addAll(new ArrayList<>(out));   // CSS repeats an odd list twice
        return out;
    }

    private void put(JSONObject it) throws Exception {
        String id = it.getString("i"), t = it.getString("t");
        float z = (float) it.optDouble("z", 0), d = density();
        if ("m".equals(t)) {
            dropShape(id);
            String key = it.getString("k");
            BitmapDescriptor icon = icons.get(key);
            if (icon == null) return;
            LatLng at = new LatLng(it.getDouble("a"), it.getDouble("o"));
            float u = (float) it.optDouble("u", 0.5), v = (float) it.optDouble("v", 0.5);
            Marker m = markers.get(id);
            if (m == null) {
                m = map.addMarker(new MarkerOptions().position(at).icon(icon).anchor(u, v).zIndex(z).flat(false));
                if (m == null) return;
                markers.put(id, m);
            } else {
                m.setPosition(at);
                if (!key.equals(m.getTag())) m.setIcon(icon);
                m.setAnchor(u, v);
                m.setZIndex(z);
            }
            m.setTag(key);
            return;
        }
        dropMarker(id);
        dropShape(id);
        int stroke = (int) it.optLong("c", 0), fill = (int) it.optLong("f", 0);
        float width = (float) it.optDouble("w", 0) * d;
        List<Object> made = new ArrayList<>();
        if ("c".equals(t)) {
            made.add(map.addCircle(new CircleOptions().center(new LatLng(it.getDouble("a"), it.getDouble("o"))).radius(it.getDouble("r"))
                    .strokeColor(stroke).strokeWidth(stroke == 0 ? 0 : width).fillColor(fill).zIndex(z)));
        } else if ("l".equals(t)) {
            JSONArray parts = it.getJSONArray("p");
            for (int i = 0; i < parts.length(); i++) {
                if (stroke == 0 || width <= 0) break;
                made.add(map.addPolyline(new PolylineOptions().addAll(points(parts.getJSONArray(i))).color(stroke).width(width).zIndex(z)
                        .startCap(new RoundCap()).endCap(new RoundCap()).jointType(JointType.ROUND).pattern(pattern(it, d))));
            }
        } else if ("g".equals(t)) {
            JSONArray polys = it.getJSONArray("p");
            for (int i = 0; i < polys.length(); i++) {
                JSONArray rings = polys.getJSONArray(i);
                PolygonOptions po = new PolygonOptions().addAll(points(rings.getJSONArray(0))).fillColor(fill)
                        .strokeColor(stroke).strokeWidth(stroke == 0 ? 0 : width).strokeJointType(JointType.ROUND).zIndex(z);
                for (int h = 1; h < rings.length(); h++) po.addHole(points(rings.getJSONArray(h)));
                List<PatternItem> pat = pattern(it, d);
                if (pat != null) po.strokePattern(pat);
                made.add(map.addPolygon(po));
            }
        }
        if (!made.isEmpty()) shapes.put(id, made);
    }

    @Override public void start() { if (!destroyed) view.onStart(); }
    @Override public void resume() { if (!destroyed) view.onResume(); }
    @Override public void pause() { if (!destroyed) view.onPause(); }
    @Override public void stop() { if (!destroyed) view.onStop(); }
    @Override public void lowMemory() { if (!destroyed) view.onLowMemory(); }
    @Override public void destroy() {
        if (destroyed) return;
        destroyed = true; map = null; listener = null; markers.clear(); shapes.clear(); icons.clear(); waiting.clear();
        view.onDestroy();
    }
}
