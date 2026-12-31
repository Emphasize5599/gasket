package com.bensanzone.fuelmap;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;

/**
 * State road lists that need a free key: the address and the way the key goes along, by key id. The page names only the id,
 * so a key can go nowhere else. None of these has been read with a real key yet (docs/ROAD_UPDATES.md). No Android classes
 * here, so the JVM tests can run it.
 */
final class KeyedFeeds {
    private KeyedFeeds() { }
    // {address, header name, header value}; @KEY@ is the key, @BASIC@ is Base64 of "user name:password"
    private static final Map<String, String[]> FEEDS = new HashMap<>();
    static {
        FEEDS.put("txdot", new String[]{"https://api.drivetexas.org/api/conditions.wzdx.geojson?key=@KEY@"});
        FEEDS.put("wydot", new String[]{"https://sdx-service.trihydro.com/api/wz/cwz-feed?postalAbbreviation=wy", "Authorization", "Bearer @KEY@"});
        FEEDS.put("ohgo", new String[]{"https://publicapi.ohgo.com/api/work-zones/wzdx/4.2?api-key=@KEY@"});
        FEEDS.put("cotrip", new String[]{"https://data.cotrip.org/api/v1/cwz?apiKey=@KEY@"});
        FEEDS.put("az511", new String[]{"https://az511.com/api/v2/get/event?format=json&key=@KEY@"});
        FEEDS.put("ga511", new String[]{"https://511ga.org/api/v2/get/event?format=json&key=@KEY@"});
        FEEDS.put("ncdot", new String[]{"https://www.drivenc.gov/api/wzdx?key=@KEY@"});
        FEEDS.put("vdot", new String[]{"https://data.511-atis-ttrip-prod.iteriscloud.com/smarterRoads/workzone/workZoneJSON/current/workZone.json?token=@KEY@"});
        FEEDS.put("idot", new String[]{"https://wzad-idot.illinois.gov/cwz/01.00?api_key=@KEY@"});
        FEEDS.put("nysdot", new String[]{"https://nysdot.carsprogram.org/carsapi_v1/api/wzdx", "Authorization", "Basic @BASIC@"});
        FEEDS.put("udot", new String[]{"https://www.udottraffic.utah.gov/api/v2/get/event?format=json&key=@KEY@"});
        FEEDS.put("nvroads", new String[]{"https://www.nvroads.com/api/v2/get/event?format=json&key=@KEY@"});
        FEEDS.put("odot-or", new String[]{"https://api.odot.state.or.us/WZDx/v4.0/Workzones", "Ocp-Apim-Subscription-Key", "@KEY@"});
        FEEDS.put("mdot", new String[]{"https://mdotridedata.state.mi.us/api/v1/organization/michigan_department_of_transportation/dataset/work_zone_information/query?limit=200&_format=json", "api_key", "@KEY@"});
        FEEDS.put("paturnpike", new String[]{"https://atms.paturnpike.com/api/WZDxWorkZoneFeed?api_key=@KEY@"});
        FEEDS.put("iltollway", new String[]{"https://tims2go.tollway.state.il.us/wzdx/v4.2?api_key=@KEY@"});
        FEEDS.put("massdot", new String[]{"https://api.massdot-swzm.com/api/v1/cwz/work-zone-feed", "Authorization", "Bearer @KEY@"});
    }
    static boolean has(String id) { return id != null && FEEDS.containsKey(id); }
    static String url(String id, String key) throws Exception { return FEEDS.get(id)[0].replace("@KEY@", URLEncoder.encode(key, "UTF-8")); }
    /** {name, value}, or null when the key is in the address. */
    static String[] header(String id, String key) {
        String[] f = FEEDS.get(id);
        if (f.length < 3) return null;
        return new String[]{f[1], f[2].replace("@KEY@", key).replace("@BASIC@", Base64.getEncoder().encodeToString(key.getBytes(StandardCharsets.UTF_8)))};
    }
}
