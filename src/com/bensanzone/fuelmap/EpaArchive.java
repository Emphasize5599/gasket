package com.bensanzone.fuelmap;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/**
 * 0.0.612 (owner: fueleconomy.gov was down for days with no notice): the EPA's own full download (vehicles.csv, as saved
 * by the Internet Archive) answering the same requests Gasket sends to fueleconomy.gov/ws/rest/vehicle/: menu/year,
 * menu/make, menu/model, menu/options and a vehicle record by id, in the web service's JSON shape (every value a string,
 * menus as {"menuItem":[{"text","value"}]}). Plain Java (no Android classes), so it is tested with a JDK in CI.
 * Memory: one small entry per vehicle (~50,000); a record is read again from the file when asked for.
 */
final class EpaArchive {
    static final String ENTRY = "vehicles.csv";

    private static final class Row { int year; String make, model, id, option, detail, kind; int line; }

    /** What drives the car, from the EPA's atvType / fuelType: phev, ev, h2, hybrid, ffv or gas (gas, diesel, CNG...). */
    static String kind(String atv, String fuel) {
        String a = atv == null ? "" : atv.trim().toLowerCase(), f = fuel == null ? "" : fuel.trim().toLowerCase();
        if (a.startsWith("plug-in")) return "phev";
        if (a.equals("ev") || f.equals("electricity")) return "ev";
        if (a.equals("fcv") || f.contains("hydrogen")) return "h2";
        if (a.equals("hybrid")) return "hybrid";
        if (a.equals("ffv")) return "ffv";
        return "gas";
    }
    /** The EPA files the Lamborghini Revuelto and Temerario under "Hybrid", with a 240 V charging time: they plug in. */
    static String kind(String atv, String fuel, String charge240) {
        String k = kind(atv, fuel);
        if (!"hybrid".equals(k)) return k;
        try { return Double.parseDouble(charge240 == null ? "" : charge240.trim()) > 0 ? "phev" : k; } catch (NumberFormatException e) { return k; }
    }
    /** The app's vehicle types (Add car): menus list only what the type can be. No type = everything. */
    static boolean fits(String type, String kind) {
        if (type == null || type.isEmpty()) return true;
        switch (type) {
            case "phev": return "phev".equals(kind);
            case "fuel": return !"ev".equals(kind) && !"phev".equals(kind);
            case "ev": return "ev".equals(kind);
            case "h2": case "hybrid": case "ffv": return type.equals(kind);
            default: return true;
        }
    }

    private final File csv;
    private final String[] header;
    private final List<Row> rows = new ArrayList<>();
    private final Map<String, Row> byId = new HashMap<>();

    EpaArchive(File csv) throws IOException {
        this.csv = csv;
        try (BufferedReader r = reader(csv)) {
            String h = r.readLine();
            if (h == null) throw new IOException("Empty EPA list");
            if (h.startsWith("﻿")) h = h.substring(1);
            header = split(h).toArray(new String[0]);
            int cYear = col("year"), cMake = col("make"), cModel = col("model"), cId = col("id"), cTrany = col("trany"), cCyl = col("cylinders"),
                cDispl = col("displ"), cT = col("tCharger"), cS = col("sCharger"), cAtv = col("atvType"), cEng = col("eng_dscr"), cTd = col("trans_dscr"), cFuel = col("fuelType"), cCharge = col("charge240");
            if (cYear < 0 || cMake < 0 || cModel < 0 || cId < 0) throw new IOException("Not the EPA vehicle list");
            String line; int n = 0;
            Map<String, String> intern = new HashMap<>();
            while ((line = r.readLine()) != null) {
                n++;
                if (line.isEmpty()) continue;
                List<String> f = split(line);
                if (f.size() < header.length) continue;
                Row x = new Row();
                try { x.year = Integer.parseInt(f.get(cYear).trim()); } catch (NumberFormatException e) { continue; }
                x.make = keep(intern, f.get(cMake).trim()); x.model = keep(intern, f.get(cModel).trim()); x.id = f.get(cId).trim(); x.line = n;
                x.option = option(at(f, cTrany), at(f, cCyl), at(f, cDispl), at(f, cT), at(f, cS));
                if ("FFV".equalsIgnoreCase(at(f, cAtv).trim())) x.option = sep(new StringBuilder(x.option)).append("FFV").toString();
                x.detail = join(at(f, cEng), at(f, cTd), at(f, cFuel)); x.kind = kind(at(f, cAtv), at(f, cFuel), at(f, cCharge));
                if (x.make.isEmpty() || x.model.isEmpty() || x.id.isEmpty()) continue;
                rows.add(x); byId.put(x.id, x);
            }
        }
        if (rows.isEmpty()) throw new IOException("Empty EPA list");
    }

    int size() { return rows.size(); }

    /** "Automatic (S6)", "6", "3.5", "T", "" -> "Auto (S6), 6 cyl, 3.5 L, Turbo" (the web service's option text). */
    static String option(String trany, String cyl, String displ, String turbo, String super_) {
        String t = trany == null ? "" : trany.trim();
        if (t.startsWith("Automatic")) t = "Auto" + t.substring("Automatic".length());
        else if (t.startsWith("Manual")) t = "Man" + t.substring("Manual".length());
        StringBuilder b = new StringBuilder(t);
        if (cyl != null && !cyl.trim().isEmpty() && !"0".equals(cyl.trim())) sep(b).append(cyl.trim()).append(" cyl");
        if (displ != null && !displ.trim().isEmpty() && !"0".equals(displ.trim()) && !"0.0".equals(displ.trim())) sep(b).append(displ.trim()).append(" L");
        if (turbo != null && "T".equalsIgnoreCase(turbo.trim())) sep(b).append("Turbo");
        if (super_ != null && "S".equalsIgnoreCase(super_.trim())) sep(b).append("Supercharger");
        return b.toString();
    }

    /** One request path, as the app sends it after .../ws/rest/vehicle/ : the response body, or null when unknown. */
    String answer(String path) throws IOException {
        String p = path == null ? "" : path.trim(), q = "";
        int i = p.indexOf('?');
        if (i >= 0) { q = p.substring(i + 1); p = p.substring(0, i); }
        Map<String, String> a = query(q);
        String type = a.get("gasketType");
        if ("menu/year".equals(p)) {
            TreeSet<Integer> ys = new TreeSet<>(Collections.reverseOrder());
            for (Row x : rows) if (fits(type, x.kind)) ys.add(x.year);
            List<String> l = new ArrayList<>(); for (Integer y : ys) l.add(String.valueOf(y));
            return menu(l, null);
        }
        if ("menu/make".equals(p)) {
            int y = year(a);
            TreeSet<String> s = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
            for (Row x : rows) if (x.year == y && fits(type, x.kind)) s.add(x.make);
            return menu(new ArrayList<>(s), null);
        }
        if ("menu/model".equals(p)) {
            int y = year(a); String mk = a.get("make");
            TreeSet<String> s = new TreeSet<>(String.CASE_INSENSITIVE_ORDER);
            for (Row x : rows) if (x.year == y && x.make.equalsIgnoreCase(mk) && fits(type, x.kind)) s.add(x.model);
            return menu(new ArrayList<>(s), null);
        }
        if ("menu/options".equals(p)) {
            int y = year(a); String mk = a.get("make"), md = a.get("model");
            List<String> text = new ArrayList<>(), ids = new ArrayList<>();
            List<Row> found = new ArrayList<>();
            for (Row x : rows) if (x.year == y && x.make.equalsIgnoreCase(mk) && x.model.equalsIgnoreCase(md) && fits(type, x.kind)) found.add(x);
            // the same text twice (say an FFV and a plain engine, or a California model): add what tells them apart
            for (Row x : found) { int same = 0; for (Row o : found) if (o.option.equals(x.option)) same++; text.add(same > 1 && !x.detail.isEmpty() ? x.option + " (" + x.detail + ")" : x.option); ids.add(x.id); }
            boolean[] dup = new boolean[text.size()];
            for (int k = 0; k < text.size(); k++) dup[k] = text.indexOf(text.get(k)) != k || text.lastIndexOf(text.get(k)) != k;
            for (int k = 0; k < text.size(); k++) if (dup[k]) text.set(k, text.get(k) + ", EPA #" + ids.get(k));
            return menu(text, ids);
        }
        if (p.matches("\\d{1,7}")) {
            Row x = byId.get(p);
            return x == null ? null : record(x);
        }
        return null;
    }

    private String record(Row x) throws IOException {
        try (BufferedReader r = reader(csv)) {
            String line = null;
            for (int n = 0; n <= x.line; n++) { line = r.readLine(); if (line == null) return null; }
            List<String> f = split(line);
            StringBuilder b = new StringBuilder("{");
            for (int c = 0; c < header.length && c < f.size(); c++) {
                if (c > 0) b.append(',');
                str(b, header[c]); b.append(':'); str(b, f.get(c));
            }
            return b.append('}').toString();
        }
    }

    private static String menu(List<String> text, List<String> values) {
        StringBuilder b = new StringBuilder("{\"menuItem\":[");
        for (int i = 0; i < text.size(); i++) {
            if (i > 0) b.append(',');
            b.append("{\"text\":"); str(b, text.get(i)); b.append(",\"value\":"); str(b, values == null ? text.get(i) : values.get(i)); b.append('}');
        }
        return b.append("]}").toString();
    }

    /** Writes the zip's vehicles.csv to out (through a temporary file, so a broken download never replaces a good list). */
    static void unzipCsv(InputStream zip, File out) throws IOException {
        File tmp = new File(out.getPath() + ".part");
        boolean found = false;
        try (ZipInputStream z = new ZipInputStream(zip)) {
            ZipEntry e;
            while ((e = z.getNextEntry()) != null) {
                if (e.isDirectory() || !ENTRY.equalsIgnoreCase(new File(e.getName()).getName())) continue;
                try (OutputStream o = new FileOutputStream(tmp)) {
                    byte[] buf = new byte[65536]; int n; long total = 0;
                    while ((n = z.read(buf)) > 0) { total += n; if (total > 200_000_000L) throw new IOException("EPA list too large"); o.write(buf, 0, n); }
                }
                found = true; break;
            }
        }
        if (!found) { tmp.delete(); throw new IOException("The archive has no " + ENTRY); }
        try { new EpaArchive(tmp); } catch (IOException e) { tmp.delete(); throw e; } // must read as the EPA list before it replaces anything
        if (out.exists() && !out.delete()) throw new IOException("Could not replace the EPA list");
        if (!tmp.renameTo(out)) throw new IOException("Could not save the EPA list");
    }

    // --- helpers ---
    private int col(String name) { for (int i = 0; i < header.length; i++) if (header[i].trim().equals(name)) return i; return -1; }
    private static String join(String... parts) { StringBuilder b = new StringBuilder(); for (String p : parts) { String t = p == null ? "" : p.trim(); if (!t.isEmpty()) sep(b).append(t); } return b.toString(); }
    private static String at(List<String> f, int c) { return c < 0 || c >= f.size() ? "" : f.get(c); }
    private static String keep(Map<String, String> m, String s) { String o = m.get(s); if (o == null) { m.put(s, s); o = s; } return o; }
    private static StringBuilder sep(StringBuilder b) { if (b.length() > 0) b.append(", "); return b; }
    private static BufferedReader reader(File f) throws IOException { return new BufferedReader(new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8), 65536); }
    private static int year(Map<String, String> a) { try { return Integer.parseInt(String.valueOf(a.get("year")).trim()); } catch (NumberFormatException e) { return -1; } }

    private static Map<String, String> query(String q) {
        Map<String, String> m = new HashMap<>();
        for (String part : q.split("&")) {
            if (part.isEmpty()) continue;
            int e = part.indexOf('=');
            try {
                String k = URLDecoder.decode(e < 0 ? part : part.substring(0, e), "UTF-8"), v = e < 0 ? "" : URLDecoder.decode(part.substring(e + 1), "UTF-8");
                m.put(k, v);
            } catch (Exception ignored) { }
        }
        return m;
    }

    /** One CSV line: commas, "quoted, fields" and "" for a quote inside quotes. */
    static List<String> split(String line) {
        List<String> out = new ArrayList<>();
        StringBuilder b = new StringBuilder();
        boolean q = false;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (q) {
                if (ch == '"') { if (i + 1 < line.length() && line.charAt(i + 1) == '"') { b.append('"'); i++; } else q = false; }
                else b.append(ch);
            } else if (ch == '"') q = true;
            else if (ch == ',') { out.add(b.toString()); b.setLength(0); }
            else b.append(ch);
        }
        out.add(b.toString());
        return out;
    }

    private static void str(StringBuilder b, String s) {
        b.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': b.append("\\\""); break;
                case '\\': b.append("\\\\"); break;
                case '\n': b.append("\\n"); break;
                case '\r': b.append("\\r"); break;
                case '\t': b.append("\\t"); break;
                default: if (c < 0x20) b.append(String.format("\\u%04x", (int) c)); else b.append(c);
            }
        }
        b.append('"');
    }
}
