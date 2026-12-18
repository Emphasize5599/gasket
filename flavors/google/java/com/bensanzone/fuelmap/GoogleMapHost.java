package com.bensanzone.fuelmap;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Point;
import android.provider.Settings;
import android.view.Choreographer;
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
import com.google.android.gms.maps.Projection;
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
import com.google.android.gms.maps.model.MapStyleOptions;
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

    // 0.0.594: label and dot animations. Items the page marks "l" (a price bubble) or "d" (a station dot) pop out of
    // their dot when they appear (a picture scaled about its anchor, which is the dot), shrink into it when they go,
    // and a bubble that moves around its dot glides there; bubbles then sway a little, rotating about the dot (Google
    // rotates a marker about its anchor). A changed picture gets a new marker first and the old one goes 50 ms
    // later, so the map never has a frame without it (station dots blinked when they were resized on zoom).
    // Off when Android's animations are off (Developer options / Remove animations).
    private final Map<String, Bitmap> pics = new HashMap<>();          // icon key -> picture (scaled for animations)
    private final Map<String, Info> info = new HashMap<>();             // marker id -> what it shows
    private final Map<String, Anim> dying = new HashMap<>();            // marker id -> shrinking out
    private final ArrayList<Anim> running = new ArrayList<>();
    private final Map<String, BitmapDescriptor[]> frames = new HashMap<>();   // icon key -> scaled copies (index = 10 x scale)
    private boolean animOn = true, ticking;
    private int popsThisMessage;
    static final int POP_MS = 240, SHRINK_MS = 180, SLIDE_MS = 280, SWAY_MS = 420, SWAP_MS = 200, SWAP_FADE_MS = 120, MAX_RUNNING = 160;
    // 0.0.601 (owner): subtler: about one small swing (was 6°, 620 ms, 170 ms decay, 300 ms period)
    static final float SWAY_DEG = 2.5f, SWAY_DECAY = 120f, SWAY_PERIOD = 340f;
    private static final int POP = 1, SHRINK = 2, SLIDE = 3, SWAY = 4, SWAP = 5;

    private static final class Info { String key, an; float cx, cy; }
    private static final class Anim {
        Marker m; String id, key; Bitmap pic; LatLng at; int type, delay, idx = -1; long t0; float from = 1f, dx, dy, s = 1f, z; boolean sway; Marker n; Anim with;
    }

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
        readAnimOn();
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
            m.setOnCameraMoveListener(() -> {
                if (!userMove || listener == null) return;
                CameraPosition c = m.getCameraPosition();
                if (c != null) listener.moving(c.target.latitude, c.target.longitude, c.zoom);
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
            style(m, this.dark);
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

    // ---------- the base map's labels (owner on 0.0.624: state names overlapped the route and markers) ----------
    // Google draws its own place names into the base map, and on Android an app can't lift its lines above them; on
    // the small maps (pictures) they sit under the page's see-through lines. Hidden: state, country, neighborhood and
    // parcel names, and points of interest (businesses, schools, ... and their icons: Gasket shows its own stations).
    // Kept: roads and their names and shields, city and town names, water, parks, borders.
    static final String HIDE =
            "{\"featureType\":\"administrative.country\",\"elementType\":\"labels\",\"stylers\":[{\"visibility\":\"off\"}]},"
          + "{\"featureType\":\"administrative.province\",\"elementType\":\"labels\",\"stylers\":[{\"visibility\":\"off\"}]},"
          + "{\"featureType\":\"administrative.neighborhood\",\"elementType\":\"labels\",\"stylers\":[{\"visibility\":\"off\"}]},"
          + "{\"featureType\":\"administrative.land_parcel\",\"elementType\":\"labels\",\"stylers\":[{\"visibility\":\"off\"}]},"
          + "{\"featureType\":\"poi\",\"elementType\":\"labels\",\"stylers\":[{\"visibility\":\"off\"}]}";
    // A map with a JSON style doesn't show Google's dark color scheme (Maps SDK docs, "Map color scheme"), so dark mode
    // brings its own colors: neutral greys close to Google's dark map, leaving the route blues and hazard colors to Gasket.
    static final String DARK =
            "{\"elementType\":\"geometry\",\"stylers\":[{\"color\":\"#1f2226\"}]},"
          + "{\"elementType\":\"labels.text.fill\",\"stylers\":[{\"color\":\"#9aa0a6\"}]},"
          + "{\"elementType\":\"labels.text.stroke\",\"stylers\":[{\"color\":\"#1f2226\"}]},"
          + "{\"featureType\":\"administrative\",\"elementType\":\"geometry.stroke\",\"stylers\":[{\"color\":\"#4b5057\"}]},"
          + "{\"featureType\":\"administrative.locality\",\"elementType\":\"labels.text.fill\",\"stylers\":[{\"color\":\"#c3c7cc\"}]},"
          + "{\"featureType\":\"landscape.natural\",\"elementType\":\"geometry\",\"stylers\":[{\"color\":\"#22262a\"}]},"
          + "{\"featureType\":\"poi\",\"elementType\":\"geometry\",\"stylers\":[{\"color\":\"#25292e\"}]},"
          + "{\"featureType\":\"poi.park\",\"elementType\":\"geometry\",\"stylers\":[{\"color\":\"#1d2a23\"}]},"
          + "{\"featureType\":\"road\",\"elementType\":\"geometry.fill\",\"stylers\":[{\"color\":\"#363a40\"}]},"
          + "{\"featureType\":\"road\",\"elementType\":\"geometry.stroke\",\"stylers\":[{\"color\":\"#1a1d21\"}]},"
          + "{\"featureType\":\"road\",\"elementType\":\"labels.text.fill\",\"stylers\":[{\"color\":\"#9aa0a6\"}]},"
          + "{\"featureType\":\"road.highway\",\"elementType\":\"geometry.fill\",\"stylers\":[{\"color\":\"#4a4f56\"}]},"
          + "{\"featureType\":\"road.highway\",\"elementType\":\"labels.text.fill\",\"stylers\":[{\"color\":\"#c3c7cc\"}]},"
          + "{\"featureType\":\"transit\",\"elementType\":\"geometry\",\"stylers\":[{\"color\":\"#2c3036\"}]},"
          + "{\"featureType\":\"water\",\"elementType\":\"geometry\",\"stylers\":[{\"color\":\"#0f1620\"}]},"
          + "{\"featureType\":\"water\",\"elementType\":\"labels.text.fill\",\"stylers\":[{\"color\":\"#4e5d6c\"}]}";

    /** The base map's look: dark or light, with the colliding labels hidden. A style Google refuses falls back to its
     *  own look (all labels, dark scheme) rather than a broken map. */
    static void style(GoogleMap m, boolean dark) {
        m.setMapColorScheme(dark ? MapColorScheme.DARK : MapColorScheme.LIGHT);
        boolean ok = false;
        try { ok = m.setMapStyle(new MapStyleOptions("[" + (dark ? DARK + "," : "") + HIDE + "]")); }
        catch (Exception e) { android.util.Log.w("Gasket", "Map style refused", e); }
        if (!ok) { android.util.Log.w("Gasket", "Map style not applied; Google's own look"); m.setMapStyle(null); }
    }

    @Override public void dark(boolean d) {
        dark = d;
        if (map != null) style(map, d);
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
            popsThisMessage = 0;
            if (o.optBoolean("reset")) {
                for (Anim a : running) if (a.type == SHRINK || a.type == SWAP) a.m.remove();
                running.clear(); dying.clear(); frames.clear();
                for (Marker m : markers.values()) m.remove();
                for (String id : new ArrayList<>(shapes.keySet())) dropShape(id);
                markers.clear(); icons.clear(); pics.clear(); info.clear();
            }
            for (Map.Entry<String, Bitmap> e : p.pictures.entrySet()) {
                icons.put(e.getKey(), BitmapDescriptorFactory.fromBitmap(e.getValue()));
                pics.put(e.getKey(), e.getValue());
            }
            JSONArray del = o.optJSONArray("del");
            if (del != null) for (int i = 0; i < del.length(); i++) { String id = del.getString(i); dropMarker(id); dropShape(id); }
            JSONArray set = o.optJSONArray("set");
            if (set != null) for (int i = 0; i < set.length(); i++) {
                try { put(set.getJSONObject(i)); } catch (Exception e) { android.util.Log.w("Gasket", "Map overlay item skipped", e); }
            }
            JSONArray drop = o.optJSONArray("drop");
            if (drop != null) for (int i = 0; i < drop.length(); i++) { icons.remove(drop.getString(i)); pics.remove(drop.getString(i)); }
        } catch (Exception e) {
            android.util.Log.w("Gasket", "Map overlay message failed", e);
        }
    }

    private float density() { return view.getResources().getDisplayMetrics().density; }

    private void dropMarker(String id) {
        Marker m = markers.remove(id);
        Info was = info.remove(id);
        if (m == null) return;
        if (!animOn || was == null || was.an.isEmpty() || running.size() >= MAX_RUNNING) { cancel(m); m.remove(); return; }
        Anim cur = find(m);
        Anim a = new Anim();
        a.m = m; a.id = id; a.key = was.key; a.pic = pics.get(was.key); a.type = SHRINK;
        a.from = cur != null && cur.type == POP ? cur.s : 1f;
        if (cur != null && cur.type == SLIDE && cur.at != null) m.setPosition(cur.at);
        cancel(m);
        if (a.pic == null) { m.remove(); return; }
        m.setRotation(0f);
        dying.put(id, a);
        begin(a);
    }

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
            String key = it.getString("k"), an = animOn ? it.optString("an", "") : "";
            BitmapDescriptor icon = icons.get(key);
            if (icon == null) return;
            LatLng at = new LatLng(it.getDouble("a"), it.getDouble("o"));
            float u = (float) it.optDouble("u", 0.5), v = (float) it.optDouble("v", 0.5);
            JSONArray c = it.optJSONArray("c");
            Info now = new Info();
            now.key = key; now.an = an;
            if (c != null) { now.cx = (float) c.optDouble(0, 0) * d; now.cy = (float) c.optDouble(1, 0) * d; }
            Info was = info.put(id, now);
            Marker m = markers.get(id);
            Anim back = m == null ? dying.remove(id) : null;
            if (back != null) {   // going out, now wanted again: grow back from where it is
                m = back.m; float s = back.s; cancel(m); markers.put(id, m);
                m.setAnchor(u, v); m.setZIndex(z); m.setPosition(at); m.setTag(key); m.setAlpha(1f);
                pop(id, m, key, at, s, "l".equals(an));
                return;
            }
            boolean calm = an.isEmpty() || running.size() >= MAX_RUNNING;
            if (m == null) {
                m = map.addMarker(new MarkerOptions().position(at).icon(calm ? icon : scaled(key, pics.get(key), 1)).anchor(u, v).zIndex(z)
                        .flat(false).alpha(calm ? 1f : 0f));
                if (m == null) return;
                m.setTag(key);
                markers.put(id, m);
                if (!calm) pop(id, m, key, at, 0f, "l".equals(an));
                return;
            }
            Anim cur = find(m);
            if (cur != null) cur.at = at;
            if (key.equals(m.getTag()) || an.isEmpty()) {
                if (cur == null || cur.type != SLIDE) m.setPosition(at);
                if (!key.equals(m.getTag())) m.setIcon(icon);
                m.setAnchor(u, v);
                m.setZIndex(z);
                m.setTag(key);
                return;
            }
            // a new picture: a new marker on top, the old one stays under it until the new one has surely drawn.
            // 0.0.595: Google uploads a new marker's picture a few frames after addMarker; removing the old one after
            // 50 ms left a gap (owner: labels "are there, then disappear, then play their animation")
            Marker n = map.addMarker(new MarkerOptions().position(at).icon(icon).anchor(u, v).zIndex(z + 0.5f).flat(false));
            if (n == null) return;
            n.setTag(key);
            markers.put(id, n);
            Anim cur0 = find(m);
            if (cur0 != null && cur0.type == SLIDE) m.setPosition(at);
            cancel(m);
            m.setRotation(0f);
            Anim old = new Anim();
            old.m = m; old.id = id; old.type = SWAP; old.n = n; old.z = z; old.at = at;
            float dx = was != null ? was.cx - now.cx : 0f, dy = was != null ? was.cy - now.cy : 0f;
            if ("l".equals(an) && !calm && Math.hypot(dx, dy) > 4 * d) {   // moved around its dot: glide there, then sway
                Anim a = new Anim();
                a.m = n; a.id = id; a.key = key; a.at = at; a.type = SLIDE; a.dx = dx; a.dy = dy; a.sway = true;
                offset(n, at, dx, dy);
                begin(a);
                old.with = a; old.dx = dx; old.dy = dy;   // the old picture glides along under it (same bubble spot)
            }
            begin(old);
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

    // ---------- 0.0.594 animations ----------
    private void readAnimOn() {
        try { animOn = Settings.Global.getFloat(view.getContext().getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0f; }
        catch (Exception e) { animOn = true; }
    }
    private Anim find(Marker m) { for (Anim a : running) if (a.m == m) return a; return null; }
    private void cancel(Marker m) {
        for (int i = running.size() - 1; i >= 0; i--) {
            Anim a = running.get(i);
            if (a.m != m) continue;
            running.remove(i);
            if (a.type == SHRINK) dying.remove(a.id);
            if (a.type == SWAY) m.setRotation(0f);
            release(a.key);
        }
    }
    private void pop(String id, Marker m, String key, LatLng at, float from, boolean sway) {
        Anim a = new Anim();
        a.m = m; a.id = id; a.key = key; a.pic = pics.get(key); a.at = at; a.type = POP; a.from = from; a.s = from; a.sway = sway;
        a.delay = Math.min(240, 14 * popsThisMessage++);   // many at once ripple out instead of all together
        if (a.pic == null) { m.setAlpha(1f); return; }
        m.setRotation(0f);
        begin(a);
    }
    private void begin(Anim a) {
        a.t0 = System.nanoTime() / 1000000L;
        running.add(a);
        if (!ticking) { ticking = true; Choreographer.getInstance().postFrameCallback(tick); }
    }
    /** The picture at 10 x scale tenths (1 = 0.1 ... 12 = 1.2), scaled about the same anchor fraction = about its dot. */
    private BitmapDescriptor scaled(String key, Bitmap pic, int idx) {
        BitmapDescriptor full = icons.get(key);
        if (idx == 10 && full != null) return full;
        BitmapDescriptor[] f = frames.get(key);
        if (f == null) { f = new BitmapDescriptor[13]; frames.put(key, f); }
        if (f[idx] == null) {
            if (pic == null) return full != null ? full : BitmapDescriptorFactory.defaultMarker();
            int w = Math.max(1, Math.round(pic.getWidth() * idx / 10f)), h = Math.max(1, Math.round(pic.getHeight() * idx / 10f));
            f[idx] = BitmapDescriptorFactory.fromBitmap(idx == 10 ? pic : Bitmap.createScaledBitmap(pic, w, h, true));
        }
        return f[idx];
    }
    private void release(String key) {
        if (key == null) return;
        for (Anim a : running) if (key.equals(a.key) && (a.type == POP || a.type == SHRINK)) return;
        frames.remove(key);
    }
    private void scale(Anim a, float s) {
        a.s = s;
        int idx = Math.max(1, Math.min(12, Math.round(s * 10f)));
        if (idx == a.idx) return;
        a.idx = idx;
        a.m.setIcon(idx == 10 && icons.get(a.key) != null ? icons.get(a.key) : scaled(a.key, a.pic, idx));
    }
    private void offset(Marker m, LatLng at, float dx, float dy) {
        Projection pr = map == null ? null : map.getProjection();
        if (pr == null) { m.setPosition(at); return; }
        Point p = pr.toScreenLocation(at);
        p.offset(Math.round(dx), Math.round(dy));
        m.setPosition(pr.fromScreenLocation(p));
    }
    private static float backOut(float p) { float c = 1.6f, q = p - 1f; return 1f + (c + 1f) * q * q * q + c * q * q; }
    private static float cubicOut(float p) { float q = 1f - p; return 1f - q * q * q; }
    private final Choreographer.FrameCallback tick = new Choreographer.FrameCallback() {
        public void doFrame(long ns) {
            ticking = false;
            if (destroyed || map == null) { running.clear(); return; }
            long now = System.nanoTime() / 1000000L;
            for (Anim a : new ArrayList<>(running)) {
                if (!running.contains(a)) continue;
                float t = now - a.t0 - a.delay;
                if (t < 0) continue;
                boolean done = false;
                switch (a.type) {
                    case POP: {
                        float p = Math.min(1f, t / POP_MS);
                        scale(a, a.from + (1f - a.from) * backOut(p));
                        if (a.from < 0.05f) a.m.setAlpha(Math.min(1f, p * 3f));
                        if (p >= 1f) { a.m.setAlpha(1f); scale(a, 1f); done = !next(a, now); }
                        break;
                    }
                    case SHRINK: {
                        float p = Math.min(1f, t / SHRINK_MS);
                        scale(a, Math.max(0.1f, a.from * (1f - p * p * p)));
                        a.m.setAlpha(1f - p);
                        if (p >= 1f) { a.m.remove(); dying.remove(a.id); done = true; }
                        break;
                    }
                    case SLIDE: {
                        float p = Math.min(1f, t / SLIDE_MS), e = 1f - cubicOut(p);
                        offset(a.m, a.at, a.dx * e, a.dy * e);
                        if (p >= 1f) { a.m.setPosition(a.at); done = !next(a, now); }
                        break;
                    }
                    case SWAY: {
                        float p = Math.min(1f, t / SWAY_MS);
                        a.m.setRotation(p >= 1f ? 0f : (float) (SWAY_DEG * Math.exp(-t / SWAY_DECAY) * Math.sin(2 * Math.PI * t / SWAY_PERIOD)));
                        done = p >= 1f;
                        break;
                    }
                    default: {   // SWAP: the old picture under the new one, gliding with it, then fading
                        Anim w = a.with;
                        if (w != null && w.type == SLIDE && running.contains(w)) {
                            float e = 1f - cubicOut(Math.min(1f, (now - w.t0 - w.delay) / (float) SLIDE_MS));
                            offset(a.m, a.at, -a.dx * (1f - e), -a.dy * (1f - e));
                        }
                        if (t > SWAP_FADE_MS) a.m.setAlpha(Math.max(0f, 1f - (t - SWAP_FADE_MS) / (float) (SWAP_MS - SWAP_FADE_MS)));
                        if (t >= SWAP_MS) { a.m.remove(); if (a.n != null && markers.get(a.id) == a.n) a.n.setZIndex(a.z); done = true; }
                    }
                }
                if (done) { running.remove(a); release(a.key); }
            }
            if (!running.isEmpty() && !ticking) { ticking = true; Choreographer.getInstance().postFrameCallback(this); }
        }
    };
    /** After a pop or a glide: a bubble sways about its dot. False when nothing follows. */
    private boolean next(Anim a, long now) {
        if (!a.sway) return false;
        String key = a.key; a.key = null; release(key); a.key = key;
        a.type = SWAY; a.t0 = now; a.delay = 0; a.sway = false;
        return true;
    }

    // ---------- pictures for the page's small maps (assets/web/gsnap.js) ----------
    // A second, hidden Google map: placed under the page's small map (whose page element covers it, so nothing shows
    // through), sized to it, moved to its center and zoom; once Google says it has drawn, GoogleMap.snapshot. Hidden
    // again when no picture is wanted for a moment. One picture at a time, in the order asked.
    static final int SNAP_WAIT_MS = 6000, SNAP_TAKE_MS = 2500, SNAP_HIDE_MS = 1500, SNAP_SETTLE_MS = 80;
    private static final class Snap { int id, x, y, w, h; double lat, lng; float zoom; boolean sat, dark, taken; Snapped cb; }
    private final java.util.ArrayDeque<Snap> snaps = new java.util.ArrayDeque<>();
    private final android.os.Handler ui = new android.os.Handler(android.os.Looper.getMainLooper());
    private final java.util.concurrent.ExecutorService encoder = java.util.concurrent.Executors.newSingleThreadExecutor();
    private MapView snapView;
    private GoogleMap snapMap;
    private Snap snapping;
    private int snapStyle;   // the hidden map's style: 0 none yet, 1 light, 2 dark
    private boolean started, resumed;
    private final Runnable hideSnap = () -> { if (snapping == null && snapView != null) snapView.setVisibility(View.INVISIBLE); };

    @Override public void snapshot(int id, double lat, double lng, float zoom, int x, int y, int w, int h, boolean satellite, boolean dark, Snapped cb) {
        if (destroyed) { cb.done(null, false, "map closed"); return; }
        Snap s = new Snap();
        s.id = id; s.lat = lat; s.lng = lng; s.zoom = zoom; s.x = x; s.y = y; s.w = w; s.h = h; s.sat = satellite; s.dark = dark; s.cb = cb;
        snaps.add(s);
        nextSnap();
    }

    @Override public void dropSnapshot(int id) {
        for (Iterator<Snap> it = snaps.iterator(); it.hasNext(); ) if (it.next().id == id) it.remove();
    }

    private void nextSnap() {
        if (snapping != null || destroyed) return;
        Snap s = snaps.poll();
        if (s == null) { ui.removeCallbacks(hideSnap); ui.postDelayed(hideSnap, SNAP_HIDE_MS); return; }
        ui.removeCallbacks(hideSnap);
        if (!makeSnapView()) { s.cb.done(null, false, "no place for the picture map"); nextSnap(); return; }
        snapping = s;
        final Snap me = s;
        ui.postDelayed(() -> { if (snapping == me) take(me, true); }, SNAP_WAIT_MS);               // drawn or not
        ui.postDelayed(() -> { if (snapping == me) endSnap(me, null, false, "no picture"); }, SNAP_WAIT_MS + 2000);
        android.widget.FrameLayout.LayoutParams lp = new android.widget.FrameLayout.LayoutParams(s.w, s.h);
        lp.gravity = android.view.Gravity.TOP | android.view.Gravity.START;
        snapView.setLayoutParams(lp);
        snapView.setTranslationX(s.x);
        snapView.setTranslationY(s.y);
        snapView.setVisibility(View.VISIBLE);
        aimWhenLaid(s);
    }

    private boolean makeSnapView() {
        if (snapView != null) return true;
        if (!(view.getParent() instanceof android.view.ViewGroup)) return false;
        GoogleMapOptions o = new GoogleMapOptions().compassEnabled(false).zoomControlsEnabled(false).mapToolbarEnabled(false)
                .rotateGesturesEnabled(false).tiltGesturesEnabled(false).scrollGesturesEnabled(false).zoomGesturesEnabled(false)
                .minZoomPreference(1f).maxZoomPreference(21f);
        snapView = new MapView(view.getContext(), o);
        snapView.setClickable(false);
        snapView.setFocusable(false);
        snapView.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        snapView.setVisibility(View.INVISIBLE);
        snapView.onCreate(null);
        if (started) snapView.onStart();
        if (resumed) snapView.onResume();
        // under everything: the main map and the page draw over it
        ((android.view.ViewGroup) view.getParent()).addView(snapView, 0, new android.widget.FrameLayout.LayoutParams(1, 1));
        snapView.getMapAsync(m -> {
            if (destroyed) return;
            snapMap = m;
            m.getUiSettings().setAllGesturesEnabled(false);
            m.getUiSettings().setMapToolbarEnabled(false);
            m.getUiSettings().setIndoorLevelPickerEnabled(false);
            m.setIndoorEnabled(false);
            m.setOnMarkerClickListener(mk -> true);
            if (snapping != null) aimWhenLaid(snapping);
        });
        return true;
    }

    /** Once the hidden map has its new size (a camera set before the layout would frame the old size). */
    private void aimWhenLaid(final Snap s) {
        if (snapMap == null || snapping != s) return;
        if (!snapView.isLayoutRequested() && snapView.getWidth() == s.w && snapView.getHeight() == s.h) { aim(s); return; }
        snapView.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
            @Override public void onLayoutChange(View v, int l, int t, int r, int b, int ol, int ot, int or, int ob) {
                if (snapping != s) { v.removeOnLayoutChangeListener(this); return; }
                if (r - l != s.w || b - t != s.h) return;
                v.removeOnLayoutChangeListener(this);
                ui.post(() -> aim(s));
            }
        });
    }

    private void aim(final Snap s) {
        if (snapMap == null || snapping != s) return;
        GoogleMap m = snapMap;
        int type = s.sat ? GoogleMap.MAP_TYPE_SATELLITE : GoogleMap.MAP_TYPE_NORMAL;
        if (m.getMapType() != type) m.setMapType(type);
        if (snapStyle != (s.dark ? 2 : 1)) { style(m, s.dark); snapStyle = s.dark ? 2 : 1; }   // restyling redraws: only on a change
        CameraPosition was = m.getCameraPosition(), to = new CameraPosition(new LatLng(s.lat, s.lng), s.zoom, 0f, 0f);
        // Google says when it has drawn everything for the view it has once the camera is there (onCameraIdle);
        // asked before that, it would answer at once for the old view.
        Runnable whenDrawn = () -> {
            if (snapping != s || snapMap == null) return;
            snapMap.setOnMapLoadedCallback(() -> ui.postDelayed(() -> { if (snapping == s) take(s, false); }, SNAP_SETTLE_MS));
            ui.postDelayed(() -> { if (snapping == s) take(s, true); }, SNAP_TAKE_MS);   // never says so (offline, slow)
        };
        boolean same = was != null && Math.abs(was.target.latitude - s.lat) < 1e-7 && Math.abs(was.target.longitude - s.lng) < 1e-7 && Math.abs(was.zoom - s.zoom) < 1e-4;
        if (same) { whenDrawn.run(); return; }
        m.setOnCameraIdleListener(() -> { snapMap.setOnCameraIdleListener(null); whenDrawn.run(); });
        m.moveCamera(CameraUpdateFactory.newCameraPosition(to));
    }

    private void take(final Snap s, final boolean partial) {
        if (snapMap == null || snapping != s || s.taken) return;
        s.taken = true;
        snapMap.snapshot(bm -> {
            if (bm == null) { endSnap(s, null, false, "Google gave no picture"); return; }
            encoder.execute(() -> {
                String url = null, err = null;
                try {
                    java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
                    // satellite photos as JPEG; the drawn map as PNG (crisp road names, compresses well)
                    if (s.sat) { bm.compress(Bitmap.CompressFormat.JPEG, 84, out); url = "data:image/jpeg;base64,"; }
                    else { bm.compress(Bitmap.CompressFormat.PNG, 100, out); url = "data:image/png;base64,"; }
                    url += Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
                } catch (Throwable e) { url = null; err = "picture not saved: " + e.getClass().getSimpleName(); }
                finally { bm.recycle(); }
                final String u = url, e2 = err;
                ui.post(() -> endSnap(s, u, partial, e2));
            });
        });
    }

    /** The answer goes once per picture (a timeout and the picture can both get here); then the next one. */
    private void endSnap(Snap s, String url, boolean partial, String error) {
        Snapped cb = s.cb;
        s.cb = null;
        if (cb != null) cb.done(url, partial, error);
        if (snapping != s) return;
        snapping = null;
        if (snapMap != null) snapMap.setOnCameraIdleListener(null);
        nextSnap();
    }

    @Override public void start() { if (!destroyed) { started = true; view.onStart(); if (snapView != null) snapView.onStart(); } }
    @Override public void resume() { if (!destroyed) { resumed = true; view.onResume(); if (snapView != null) snapView.onResume(); readAnimOn(); } }
    @Override public void pause() { if (!destroyed) { resumed = false; view.onPause(); if (snapView != null) snapView.onPause(); } }
    @Override public void stop() { if (!destroyed) { started = false; view.onStop(); if (snapView != null) snapView.onStop(); } }
    @Override public void lowMemory() { if (!destroyed) { view.onLowMemory(); if (snapView != null) snapView.onLowMemory(); } }
    @Override public void destroy() {
        if (destroyed) return;
        destroyed = true; map = null; listener = null; markers.clear(); shapes.clear(); icons.clear(); waiting.clear();
        running.clear(); dying.clear(); frames.clear(); pics.clear(); info.clear();
        view.onDestroy();
        for (Snap s : snaps) if (s.cb != null) s.cb.done(null, false, "map closed");
        snaps.clear();
        if (snapping != null) endSnap(snapping, null, false, "map closed");
        ui.removeCallbacksAndMessages(null);
        encoder.shutdown();
        if (snapView != null) {
            snapView.onDestroy();
            if (snapView.getParent() instanceof android.view.ViewGroup) ((android.view.ViewGroup) snapView.getParent()).removeView(snapView);
            snapView = null; snapMap = null;
        }
    }
}
