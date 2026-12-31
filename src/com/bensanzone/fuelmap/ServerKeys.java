package com.bensanzone.fuelmap;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.net.HttpURLConnection;
import java.net.Socket;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Iterator;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * API keys fetched from the owner's companion (GET /v1/keys), kept encrypted under an Android Keystore key so they work away
 * from home. The page learns only which ids are here. It names a key as "@server:id" where a method takes one, and the value
 * is put in here, only by the method that key belongs to. Values are in no log, reply, error text, backup or export: the
 * preferences file is its own, and the app's backup copies only its main one.
 */
final class ServerKeys {
    static final String MARK = "@server:";
    static final java.util.List<String> ROADS = java.util.Arrays.asList("txdot", "cotrip", "ohgo", "vdot", "odot-or", "ncdot", "nysdot", "idot", "iltollway", "paturnpike", "mdot", "massdot", "wydot", "mtc511", "nps", "gdot", "adot", "udot", "nvdot");
    private static final String ALIAS = "gasket-server-keys-v1";
    private static final int MAX_ANSWER = 65536;
    /** A connected socket inside Tailscale, or throws NoVpn. */
    interface Tunnel { Socket connect(CompanionHttp.Target t, long deadline) throws Exception; }
    static final class NoVpn extends Exception { }

    private final SharedPreferences prefs;
    private JSONObject saved; // {at, keys}
    private int epoch;        // a clear while a fetch is under way wins

    ServerKeys(Context context) { prefs = context.getSharedPreferences("server-keys-private", Context.MODE_PRIVATE); }

    private SecretKey secret() throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore"); ks.load(null);
        if (!ks.containsAlias(ALIAS)) {
            KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            kg.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
            kg.generateKey();
        }
        return (SecretKey) ks.getKey(ALIAS, null);
    }

    private synchronized JSONObject load() {
        if (saved != null) return saved;
        JSONObject o = null;
        String s = prefs.getString("keys", "");
        if (!s.isEmpty()) try {
            String[] p = s.split(":");
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, secret(), new GCMParameterSpec(128, Base64.decode(p[0], Base64.NO_WRAP)));
            o = new JSONObject(new String(c.doFinal(Base64.decode(p[1], Base64.NO_WRAP)), StandardCharsets.UTF_8));
        } catch (Exception e) { o = null; } // the phone's key is gone (a moved install): fetched again
        if (o == null || o.optJSONObject("keys") == null) { o = new JSONObject(); try { o.put("at", 0).put("keys", new JSONObject()); } catch (Exception ignored) { } }
        return saved = o;
    }

    private synchronized void store(JSONObject o, int started) throws Exception {
        if (started != epoch) return;
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, secret());
        String s = Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(c.doFinal(o.toString().getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
        if (!prefs.edit().putString("keys", s).commit()) throw new Exception("not saved");
        saved = o;
    }

    synchronized void clear() { epoch++; saved = null; prefs.edit().clear().commit(); }

    /** The value for native use, "" when there is none. */
    String get(String id) { return load().optJSONObject("keys").optString(id, ""); }

    /** What a native method was given for the key {@code id}: a typed key as it is, this key's marker as its value, any other marker as nothing. */
    String use(String given, String id) {
        if (given == null || !given.startsWith(MARK)) return given;
        return given.equals(MARK + id) ? get(id) : "";
    }

    /** The charger finder takes its key in the address (altfuel.js): fill it in for that host only. */
    String inUrl(String url) {
        String mark = "api_key=%40server%3AnrelKey&";
        if (url == null || !url.startsWith("https://developer.nlr.gov/") || !url.contains(mark)) return url;
        try { return url.replace(mark, "api_key=" + java.net.URLEncoder.encode(get("nrelKey"), "UTF-8") + "&"); } catch (Exception e) { return url; }
    }

    /** For the page: ids and the day of the last fetch. */
    JSONObject status() throws Exception {
        JSONObject o = load(); JSONArray ids = new JSONArray();
        for (Iterator<String> i = o.getJSONObject("keys").keys(); i.hasNext(); ) ids.put(i.next());
        return new JSONObject().put("ids", ids).put("at", o.optLong("at"));
    }

    private static JSONObject fail(String code) throws Exception { return new JSONObject().put("error", code).put("code", code); }

    /** Same address rules as every companion request: https, or http only to a ts.net name or, through Tailscale's VPN, a 100.x address. */
    JSONObject fetch(String address, String token, Tunnel tunnel) throws Exception {
        final int started; synchronized (this) { started = epoch; }
        if (token == null || !token.matches("[\\x21-\\x7e]{16,512}")) return fail("setup");
        URI u;
        try { u = new URI(address == null || address.length() > 300 ? "" : address); } catch (Exception e) { return fail("setup"); }
        String host = u.getHost(), path = u.getRawPath();
        if (host == null || path == null || !path.endsWith("/v1/keys") || u.getRawUserInfo() != null || u.getRawQuery() != null || u.getRawFragment() != null) return fail("setup");
        boolean https = "https".equals(u.getScheme()), http = "http".equals(u.getScheme());
        int status; String body;
        try {
            if (https || (http && host.matches("(?i)[a-z0-9-]+(\\.[a-z0-9-]+)*\\.ts\\.net"))) {
                HttpURLConnection c = (HttpURLConnection) new URL(address).openConnection();
                try {
                    c.setInstanceFollowRedirects(false); c.setUseCaches(false); c.setConnectTimeout(10000); c.setReadTimeout(15000);
                    c.setRequestProperty("Authorization", "Bearer " + token); c.setRequestProperty("Accept", "application/json");
                    status = c.getResponseCode();
                    body = status == 200 ? read(c.getInputStream()) : "";
                } finally { c.disconnect(); }
            } else if (http) {
                CompanionHttp.Target t;
                try { t = CompanionHttp.target("GET", address); } catch (IllegalArgumentException e) { return fail("setup"); }
                long deadline = System.currentTimeMillis() + 20000;
                try (Socket s = tunnel.connect(t, deadline)) {
                    CompanionHttp.Result r = CompanionHttp.exchange(s, t, token, null, deadline);
                    status = r.status; body = r.body;
                }
            } else return fail("setup");
        } catch (NoVpn e) { return fail("novpn");
        } catch (java.net.SocketTimeoutException e) { return fail("timeout");
        } catch (Exception e) { return fail("network"); }
        if (status == 401) return fail("auth");
        if (status >= 500) return fail("server");
        JSONObject given = null, answer = null;
        // a companion before 0.1.23 answers with its page or Umbrel's login
        if (status == 200 && body.length() <= MAX_ANSWER) try { answer = new JSONObject(body); given = answer.getInt("version") == 1 ? answer.getJSONObject("keys") : null; } catch (Exception e) { given = null; }
        if (given == null) return fail("old");
        JSONObject keys = new JSONObject(); int n = 0;
        for (Iterator<String> i = given.keys(); i.hasNext() && n < 100; ) {
            String id = i.next(); Object v = given.get(id);
            if (id.matches("[A-Za-z][A-Za-z0-9-]{1,39}") && v instanceof String && ((String) v).matches("[\\x20-\\x7e]{4,512}")) { keys.put(id, v); n++; }
        }
        try { store(new JSONObject().put("at", System.currentTimeMillis()).put("keys", keys), started); } catch (Exception e) { return fail("store"); }
        return status();
    }

    private static String read(java.io.InputStream in) throws Exception {
        try (java.io.InputStream i = in; java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream()) {
            byte[] buf = new byte[8192]; int n;
            while ((n = i.read(buf)) != -1) { b.write(buf, 0, n); if (b.size() > MAX_ANSWER) break; }
            return new String(b.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}
