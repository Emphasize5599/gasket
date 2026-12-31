package com.bensanzone.fuelmap;

/**
 * Other companies' app credentials that Gasket needs for some prices and for hourly weather. They are not in the source code: the
 * build puts them in from the Actions secret GASKET_APP_KEYS or ~/.gasket/app-keys.txt (build.gradle, SIGNING.md). They can still
 * be read out of the APK. "" when a build was made without them.
 */
final class AppKeys {
    private AppKeys() { }
    static String get(String id) {
        for (String line : BuildConfig.APP_KEYS.split("\n")) {
            int at = line.indexOf('=');
            if (at > 0 && line.substring(0, at).equals(id)) return line.substring(at + 1);
        }
        return "";
    }
}
