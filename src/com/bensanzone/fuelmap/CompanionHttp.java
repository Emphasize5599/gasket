package com.bensanzone.fuelmap;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * Plain http to the home companion at a Tailscale address (100.64.0.0/10, fd7a:115c:a1e0::/48).
 *
 * Android's network security config can only allow cleartext per host name, so the WebView can't send http to
 * an IP. This client sends it over a raw socket instead, and only to a Tailscale address; MainActivity binds that
 * socket to the active network only when it is a VPN carrying a Tailscale address, so the request always travels
 * inside Tailscale's WireGuard tunnel (100.64.0.0/10 is also carrier-grade NAT space: without the tunnel the
 * request is refused, never sent). No Android classes here, so the JVM tests can run it.
 */
final class CompanionHttp {
    static final int MAX_BODY = 8000000;
    private static final int MAX_LINE = 8192, MAX_HEADERS = 100;

    private CompanionHttp() { }

    /** An IPv4 literal in Tailscale's 100.64.0.0/10 (dotted decimal, no leading zeros). No DNS. */
    static boolean tailnetIpv4(String host) {
        if (host == null) return false;
        String[] p = host.split("\\.", -1);
        if (p.length != 4) return false;
        int[] v = new int[4];
        for (int i = 0; i < 4; i++) {
            if (!p[i].matches("0|[1-9][0-9]{0,2}")) return false;
            v[i] = Integer.parseInt(p[i]);
            if (v[i] > 255) return false;
        }
        return v[0] == 100 && v[1] >= 64 && v[1] <= 127;
    }

    /** An address in Tailscale's ranges: 100.64.0.0/10 or fd7a:115c:a1e0::/48. */
    static boolean tailnetAddress(InetAddress a) {
        if (a == null) return false;
        byte[] b = a.getAddress();
        if (b.length == 4) return (b[0] & 0xff) == 100 && (b[1] & 0xc0) == 0x40;
        if (b.length == 16) return (b[0] & 0xff) == 0xfd && (b[1] & 0xff) == 0x7a && (b[2] & 0xff) == 0x11
                && (b[3] & 0xff) == 0x5c && (b[4] & 0xff) == 0xa1 && (b[5] & 0xff) == 0xe0;
        return false;
    }

    /** Where a request goes. Built only from an http URL whose host is a Tailscale IP literal. */
    static final class Target {
        final InetAddress address; final int port; final String hostHeader, path, method;
        Target(InetAddress address, int port, String hostHeader, String path, String method) {
            this.address = address; this.port = port; this.hostHeader = hostHeader; this.path = path; this.method = method;
        }
    }

    /** Only the companion's own calls: gas reads, its status, the owner's keys (ServerKeys only) and truck routes. Throws with a short reason otherwise. */
    static Target target(String method, String url) {
        if (url == null || url.length() > 300) throw new IllegalArgumentException("Bad companion address");
        URI u;
        try { u = new URI(url); } catch (Exception e) { throw new IllegalArgumentException("Bad companion address"); }
        if (!"http".equals(u.getScheme()) || u.getRawUserInfo() != null || u.getRawQuery() != null || u.getRawFragment() != null)
            throw new IllegalArgumentException("Only http to a Tailscale address goes this way");
        String host = u.getHost();
        if (host == null) throw new IllegalArgumentException("Bad companion address");
        InetAddress addr;
        if (host.startsWith("[") && host.endsWith("]")) {
            String lit = host.substring(1, host.length() - 1);
            if (!lit.matches("[0-9A-Fa-f:]{2,39}")) throw new IllegalArgumentException("Bad companion address");
            try { addr = InetAddress.getByName(lit); } catch (Exception e) { throw new IllegalArgumentException("Bad companion address"); }
        } else {
            if (!tailnetIpv4(host)) throw new IllegalArgumentException("Not a Tailscale address");
            try { addr = InetAddress.getByName(host); } catch (Exception e) { throw new IllegalArgumentException("Bad companion address"); }
        }
        if (!tailnetAddress(addr)) throw new IllegalArgumentException("Not a Tailscale address");
        int port = u.getPort() < 0 ? 80 : u.getPort();
        if (port < 1 || port > 65535) throw new IllegalArgumentException("Bad companion port");
        String path = u.getRawPath();
        if (path == null || path.length() > 200 || !path.matches("[A-Za-z0-9/._~%-]*")) throw new IllegalArgumentException("Bad companion path");
        String m = method == null ? "" : method.toUpperCase(Locale.US);
        if (!(("POST".equals(m) && (path.endsWith("/v1/read") || path.endsWith("/v1/valhalla/route") || path.endsWith("/v1/valhalla/trace_attributes")))
                || ("GET".equals(m) && (path.endsWith("/v1/status") || path.endsWith("/v1/keys") || path.endsWith("/v1/valhalla/status")))))
            throw new IllegalArgumentException("Not a companion request");
        String hostHeader = (host.indexOf(':') >= 0 && !host.startsWith("[") ? "[" + host + "]" : host) + (u.getPort() < 0 ? "" : ":" + port);
        return new Target(addr, port, hostHeader, path, m);
    }

    static final class Result { int status; String body; }

    /** One request on an already connected socket (Connection: close). {@code deadline} is System.currentTimeMillis(). */
    static Result exchange(Socket s, Target t, String token, String body, long deadline) throws IOException {
        if (token == null || !token.matches("[\\x21-\\x7e]{16,512}")) throw new IllegalArgumentException("Bad companion token");
        byte[] payload = "POST".equals(t.method) ? (body == null ? "" : body).getBytes(StandardCharsets.UTF_8) : null;
        if (payload != null && payload.length > (t.path.endsWith("/v1/read") ? 64000 : 2 * 1024 * 1024)) throw new IllegalArgumentException("Request too large");
        StringBuilder h = new StringBuilder();
        h.append(t.method).append(' ').append(t.path).append(" HTTP/1.1\r\n")
         .append("Host: ").append(t.hostHeader).append("\r\n")
         .append("Authorization: Bearer ").append(token).append("\r\n")
         .append("Accept: application/json\r\nAccept-Encoding: gzip\r\nConnection: close\r\n");
        if (payload != null) h.append("Content-Type: application/json\r\nContent-Length: ").append(payload.length).append("\r\n");
        h.append("\r\n");
        timeout(s, deadline);
        OutputStream out = s.getOutputStream();
        out.write(h.toString().getBytes(StandardCharsets.US_ASCII));
        if (payload != null) out.write(payload);
        out.flush();
        InputStream in = s.getInputStream();
        timeout(s, deadline);
        String status = line(in, s, deadline);
        if (status == null || !status.matches("HTTP/1\\.[01] [0-9]{3}( .*)?")) throw new IOException("Not an http answer");
        Result r = new Result();
        r.status = Integer.parseInt(status.substring(9, 12));
        long length = -1; boolean chunked = false, gzip = false;
        for (int n = 0; ; n++) {
            if (n > MAX_HEADERS) throw new IOException("Too many headers");
            String l = line(in, s, deadline);
            if (l == null) throw new IOException("Answer cut off");
            if (l.isEmpty()) break;
            int c = l.indexOf(':'); if (c <= 0) continue;
            String k = l.substring(0, c).trim().toLowerCase(Locale.US), v = l.substring(c + 1).trim();
            if ("content-length".equals(k)) { try { length = Long.parseLong(v); } catch (NumberFormatException e) { throw new IOException("Bad length"); } }
            else if ("transfer-encoding".equals(k) && v.toLowerCase(Locale.US).contains("chunked")) chunked = true;
            else if ("content-encoding".equals(k)) {
                if ("gzip".equalsIgnoreCase(v)) gzip = true;
                else if (!"identity".equalsIgnoreCase(v)) throw new IOException("Unknown answer encoding");
            }
        }
        if (length > MAX_BODY) throw new IOException("Answer too large");
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        if (chunked) {
            for (;;) {
                String sz = line(in, s, deadline);
                if (sz == null) throw new IOException("Answer cut off");
                int semi = sz.indexOf(';'); if (semi >= 0) sz = sz.substring(0, semi);
                long n;
                try { n = Long.parseLong(sz.trim(), 16); } catch (NumberFormatException e) { throw new IOException("Bad chunk"); }
                if (n == 0) break;
                if (b.size() + n > MAX_BODY) throw new IOException("Answer too large");
                copy(in, b, n, s, deadline);
                line(in, s, deadline);
            }
        } else if (length >= 0) copy(in, b, length, s, deadline);
        else copy(in, b, -1, s, deadline);
        r.body = new String(gzip ? unzip(b.toByteArray()) : b.toByteArray(), StandardCharsets.UTF_8);
        return r;
    }

    /** Road lookups are up to 1.8 MB and shrink about 30 times (companion 0.1.22). The limit holds for the unpacked size too. */
    private static byte[] unzip(byte[] packed) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream(Math.min(MAX_BODY, packed.length * 8));
        try (InputStream in = new java.util.zip.GZIPInputStream(new java.io.ByteArrayInputStream(packed))) {
            byte[] buf = new byte[16384];
            for (int k; (k = in.read(buf)) >= 0; ) {
                if (o.size() + k > MAX_BODY) throw new IOException("Answer too large");
                o.write(buf, 0, k);
            }
        }
        return o.toByteArray();
    }

    private static void timeout(Socket s, long deadline) throws IOException {
        long left = deadline - System.currentTimeMillis();
        if (left <= 0) throw new SocketTimeoutException("Companion timed out");
        s.setSoTimeout((int) Math.min(Integer.MAX_VALUE, left));
    }

    private static String line(InputStream in, Socket s, long deadline) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        for (;;) {
            timeout(s, deadline);
            int c = in.read();
            if (c < 0) return o.size() == 0 ? null : o.toString("ISO-8859-1");
            if (c == '\n') break;
            if (c != '\r') o.write(c);
            if (o.size() > MAX_LINE) throw new IOException("Header line too long");
        }
        return o.toString("ISO-8859-1");
    }

    /** n bytes, or to the end when n < 0; never more than MAX_BODY. */
    private static void copy(InputStream in, ByteArrayOutputStream o, long n, Socket s, long deadline) throws IOException {
        byte[] buf = new byte[8192];
        long left = n;
        while (n < 0 || left > 0) {
            timeout(s, deadline);
            int k = in.read(buf, 0, n < 0 ? buf.length : (int) Math.min(buf.length, left));
            if (k < 0) { if (n < 0) return; throw new IOException("Answer cut off"); }
            o.write(buf, 0, k); left -= k;
            if (o.size() > MAX_BODY) throw new IOException("Answer too large");
        }
    }
}
