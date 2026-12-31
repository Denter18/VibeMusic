package app.vibemusic;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.*;

/** Замена server.ts внутри приложения: интерфейс и /api на 127.0.0.1. */
public class LocalServer {
    public interface Assets { InputStream open(String path) throws IOException; }

    private static final String UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0";
    private static final String UA_KATE = "KateMobileAndroid/56 lite-460 (Android 4.4.2; SDK 19; x86; unknown Android SDK built for x86; en)";
    private static final String UA_VK = "VKAndroidApp/7.26-12755 (Android 12; SDK 31; arm64-v8a; Pixel 6; ru; 2400x1080)";
    private static final String[] AUDIO_HOSTS = {"soundhelix.com", "dzcdn.net", "deezer.com", "mzstatic.com", "apple.com", "audius.co", "audius.org", "audius.rocks", "figment.io", "staked.cloud", "theblueprint.xyz", "cultur3stake.com", "soundxyz.com", "jamendo.com", "vkuseraudio.net", "userapi.com", "vk-cdn.net", "vk-cdn.me", "mycdn.me", "vk.com"};
    private static final List<String> VK_METHODS =
            Arrays.asList("users.get", "audio.get", "audio.search", "audio.getById");

    private final int port;
    private final Assets assets;
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private final ExecutorService searchPool = Executors.newCachedThreadPool();

    public LocalServer(int port, Assets assets) {
        this.port = port;
        this.assets = assets;
    }

    public void start() throws IOException {
        ServerSocket socket = new ServerSocket(port, 50, InetAddress.getByName("127.0.0.1"));
        Thread t = new Thread(() -> {
            while (!socket.isClosed()) {
                try {
                    Socket client = socket.accept();
                    pool.execute(() -> handle(client));
                } catch (IOException ignored) {
                }
            }
        });
        t.setDaemon(true);
        t.start();
    }

    private static class Request {
        String method, path;
        final Map<String, String> query = new HashMap<>();
        final Map<String, String> headers = new HashMap<>();
        byte[] body = new byte[0];
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) != -1 && c != '\n') {
            if (c != '\r') line.write(c);
            if (line.size() > 16384) throw new IOException("header too long");
        }
        return line.toString("UTF-8");
    }

    private static Request parse(InputStream in) throws IOException {
        Request r = new Request();
        String[] first = readLine(in).split(" ");
        if (first.length < 2) throw new IOException("bad request");
        r.method = first[0];
        int q = first[1].indexOf('?');
        r.path = q < 0 ? first[1] : first[1].substring(0, q);
        if (q >= 0) {
            for (String pair : first[1].substring(q + 1).split("&")) {
                int eq = pair.indexOf('=');
                if (eq > 0) r.query.put(pair.substring(0, eq), URLDecoder.decode(pair.substring(eq + 1), "UTF-8"));
            }
        }
        String line;
        while (!(line = readLine(in)).isEmpty()) {
            int colon = line.indexOf(':');
            if (colon > 0) r.headers.put(line.substring(0, colon).toLowerCase(Locale.ROOT), line.substring(colon + 1).trim());
        }
        int length = Integer.parseInt(r.headers.getOrDefault("content-length", "0"));
        if (length < 0 || length > 65536) throw new IOException("body too large");
        r.body = new byte[length];
        new DataInputStream(in).readFully(r.body);
        return r;
    }

    private static void head(OutputStream out, int status, Map<String, String> headers) throws IOException {
        StringBuilder b = new StringBuilder("HTTP/1.1 " + status + " OK\r\nConnection: close\r\n");
        headers.forEach((k, v) -> b.append(k).append(": ").append(v).append("\r\n"));
        out.write(b.append("\r\n").toString().getBytes(StandardCharsets.ISO_8859_1));
    }

    private static void send(OutputStream out, int status, String type, byte[] body) throws IOException {
        Map<String, String> h = new LinkedHashMap<>();
        h.put("Content-Type", type);
        h.put("Content-Length", String.valueOf(body.length));
        head(out, status, h);
        out.write(body);
    }

    private static void json(OutputStream out, int status, String body) throws IOException {
        send(out, status, "application/json; charset=utf-8", body.getBytes(StandardCharsets.UTF_8));
    }

    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        copy(in, out);
        return out.toByteArray();
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) != -1) out.write(buf, 0, n);
    }

    private void handle(Socket client) {
        try (Socket c = client) {
            c.setSoTimeout(30000);
            Request r = parse(new BufferedInputStream(c.getInputStream()));
            OutputStream out = new BufferedOutputStream(c.getOutputStream());
            // Чужие адреса, указывающие на 127.0.0.1, не обслуживаем
            if (!("127.0.0.1:" + port).equals(r.headers.get("host"))) json(out, 403, "{}");
            else if (r.path.equals("/api/search")) search(r, out);
            else if (r.path.equals("/api/vk/method") && r.method.equals("POST")) vk(r, out);
            else if (r.path.equals("/api/audio-proxy")) audio(r, out);
            else file(r, out);
            out.flush();
        } catch (Exception ignored) {
            // клиент отключился или запрос некорректен
        }
    }

    private void file(Request r, OutputStream out) throws IOException {
        String path = r.path.equals("/") ? "index.html" : r.path.substring(1);
        byte[] data;
        if (path.contains("..")) path = "index.html";
        try (InputStream in = assets.open(path)) {
            data = readAll(in);
        } catch (IOException e) {
            path = "index.html";
            try (InputStream in = assets.open(path)) {
                data = readAll(in);
            }
        }
        String type = path.endsWith(".js") ? "application/javascript"
                : path.endsWith(".css") ? "text/css"
                : path.endsWith(".svg") ? "image/svg+xml"
                : path.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream";
        send(out, 200, type, data);
    }

    // ---------- ВК ----------

    private void vk(Request r, OutputStream out) throws IOException {
        String auth = r.headers.getOrDefault("authorization", "");
        String token = auth.startsWith("Bearer ") ? auth.substring(7).trim() : "";
        if (token.isEmpty()) {
            json(out, 401, "{\"error\":{\"error_code\":5,\"error_msg\":\"Missing access token\"}}");
            return;
        }
        JsonElement body = JsonParser.parseString(new String(r.body, StandardCharsets.UTF_8));
        String method = str(body, "method").trim();
        if (!VK_METHODS.contains(method)) {
            json(out, 400, "{\"error\":{\"error_code\":3,\"error_msg\":\"Unsupported VK API method\"}}");
            return;
        }
        boolean android = str(body, "preset").equals("VK_ANDROID");
        StringBuilder q = new StringBuilder();
        JsonElement params = at(body, "params");
        if (params.isJsonObject()) {
            for (Map.Entry<String, JsonElement> e : params.getAsJsonObject().entrySet()) {
                if (e.getKey().equals("access_token") || e.getKey().equals("v") || !e.getValue().isJsonPrimitive()) continue;
                q.append(enc(e.getKey())).append('=').append(enc(e.getValue().getAsString())).append('&');
            }
        }
        q.append("access_token=").append(enc(token)).append("&v=").append(android ? "5.131" : "5.95");
        try {
            HttpURLConnection con = open("https://api.vk.com/method/" + method + "?" + q, android ? UA_VK : UA_KATE);
            int status = con.getResponseCode();
            if (status >= 400) {
                json(out, status, "{\"error\":{\"error_code\":-1,\"error_msg\":\"HTTP " + status + " от API ВК\"}}");
                return;
            }
            try (InputStream in = con.getInputStream()) {
                send(out, 200, "application/json; charset=utf-8", readAll(in));
            }
        } catch (IOException e) {
            json(out, 502, "{\"error\":{\"error_code\":-1,\"error_msg\":\"Не удалось связаться с API ВК\"}}");
        }
    }

    // ---------- Аудио ----------

    static boolean allowedAudio(String raw) {
        try {
            URL url = new URL(raw);
            if (!url.getProtocol().equals("https") && !url.getProtocol().equals("http")) return false;
            String host = url.getHost().toLowerCase(Locale.ROOT);
            for (String s : AUDIO_HOSTS) {
                if (host.equals(s) || host.endsWith("." + s)) return true;
            }
        } catch (MalformedURLException ignored) {
        }
        return false;
    }

    private void audio(Request r, OutputStream out) throws IOException {
        String target = r.query.getOrDefault("url", "").trim();
        String preset = r.query.getOrDefault("preset", "").toUpperCase(Locale.ROOT);
        if (!allowedAudio(target)) {
            json(out, 400, "{\"error\":\"Invalid or unsupported audio URL\"}");
            return;
        }
        String ua = preset.equals("VK_ANDROID") ? UA_VK : preset.equals("KATE_MOBILE") ? UA_KATE : UA;
        HttpURLConnection con = null;
        int status = 0;
        // Переходы проверяем вручную, чтобы не уйти на посторонний хост
        for (int hop = 0; hop < 5; hop++) {
            con = open(target, ua);
            con.setInstanceFollowRedirects(false);
            if (r.headers.containsKey("range")) con.setRequestProperty("Range", r.headers.get("range"));
            status = con.getResponseCode();
            String location = con.getHeaderField("Location");
            if (status < 300 || status >= 400 || location == null) break;
            target = new URL(new URL(target), location).toString();
            if (!allowedAudio(target)) {
                json(out, 403, "{\"error\":\"Redirected to disallowed audio host\"}");
                return;
            }
        }
        if (status != 200 && status != 206) {
            json(out, status >= 400 ? status : 502, "{\"error\":\"Failed to fetch audio stream\"}");
            return;
        }
        String type = con.getContentType() == null ? "" : con.getContentType();
        if (target.toLowerCase(Locale.ROOT).contains(".m3u8") || type.toLowerCase(Locale.ROOT).contains("mpegurl")) {
            try (InputStream in = con.getInputStream()) {
                String list = rewritePlaylist(new String(readAll(in), StandardCharsets.UTF_8), target, preset);
                send(out, 200, "application/vnd.apple.mpegurl", list.getBytes(StandardCharsets.UTF_8));
            }
            return;
        }
        Map<String, String> h = new LinkedHashMap<>();
        h.put("Content-Type", type.isEmpty() ? "audio/mpeg" : type);
        for (String name : new String[] {"Content-Length", "Content-Range", "Accept-Ranges", "Cache-Control"}) {
            String value = con.getHeaderField(name);
            if (value != null) h.put(name, value);
        }
        head(out, status, h);
        try (InputStream in = con.getInputStream()) {
            copy(in, out);
        }
    }

    static String rewritePlaylist(String list, String base, String preset) {
        Pattern uri = Pattern.compile("URI=\"([^\"]+)\"");
        StringBuilder result = new StringBuilder();
        for (String line : list.split("\r?\n")) {
            String t = line.trim();
            if (t.startsWith("#")) {
                Matcher m = uri.matcher(line);
                StringBuffer sb = new StringBuffer();
                while (m.find()) {
                    m.appendReplacement(sb, Matcher.quoteReplacement("URI=\"" + wrap(m.group(1), base, preset) + "\""));
                }
                m.appendTail(sb);
                result.append(sb);
            } else {
                result.append(t.isEmpty() ? line : wrap(t, base, preset));
            }
            result.append('\n');
        }
        return result.toString();
    }

    private static String wrap(String raw, String base, String preset) {
        try {
            String abs = new URL(new URL(base), raw).toString();
            if (!allowedAudio(abs)) return raw;
            boolean known = preset.equals("KATE_MOBILE") || preset.equals("VK_ANDROID");
            return "/api/audio-proxy?url=" + enc(abs) + (known ? "&preset=" + preset : "");
        } catch (IOException e) {
            return raw;
        }
    }

    // ---------- Поиск ----------

    private void search(Request r, OutputStream out) throws Exception {
        String q = r.query.getOrDefault("q", "").trim();
        String filter = r.query.getOrDefault("filter", "ALL").toUpperCase(Locale.ROOT);
        List<JsonObject> tracks = new ArrayList<>();
        if (!q.isEmpty()) {
            if (filter.equals("YT_MUSIC") || filter.equals("YOUTUBE") || filter.equals("SOUNDCLOUD")) {
                tracks = bySource(q, filter);
            } else {
                List<Future<List<JsonObject>>> jobs = new ArrayList<>();
                for (String f : new String[] {"YT_MUSIC", "SOUNDCLOUD", "YOUTUBE"}) {
                    jobs.add(searchPool.submit(() -> bySource(q, f)));
                }
                List<List<JsonObject>> lists = new ArrayList<>();
                for (Future<List<JsonObject>> job : jobs) lists.add(job.get());
                for (int i = 0; i < 20; i++) {
                    for (List<JsonObject> list : lists) {
                        if (i < list.size()) tracks.add(list.get(i));
                    }
                }
            }
        }
        JsonArray array = new JsonArray();
        tracks.forEach(array::add);
        JsonObject result = new JsonObject();
        result.add("tracks", array);
        json(out, 200, result.toString());
    }

    private List<JsonObject> bySource(String q, String filter) {
        try {
            if (filter.equals("YT_MUSIC")) {
                List<JsonObject> found = attempt(() -> parseYtMusic(youtube("music.youtube.com", "WEB_REMIX", "1.20250205.01.00", q, "EgWKAQIIAWoKEAMQBBAJEAoQBQ%3D%3D")));
                return found.isEmpty() ? attempt(() -> parseDeezer(get("https://api.deezer.com/search?limit=15&q=" + enc(q)), filter)) : found;
            }
            if (filter.equals("YOUTUBE")) {
                List<JsonObject> found = attempt(() -> parseYouTube(youtube("www.youtube.com", "WEB", "2.20250205.01.00", q, null)));
                return found.isEmpty() ? attempt(() -> parseItunes(get("https://itunes.apple.com/search?media=music&entity=song&limit=15&term=" + enc(q)), filter)) : found;
            }
            List<JsonObject> found = attempt(() -> parseAudius(get("https://discoveryprovider.audius.co/v1/tracks/search?app_name=VibeMusic&query=" + enc(q))));
            return found.isEmpty() ? attempt(() -> parseDeezer(get("https://api.deezer.com/search?limit=15&q=" + enc(q + " remix")), filter)) : found;
        } catch (Exception e) {
            return new ArrayList<>();
        }
    }

    private static List<JsonObject> attempt(Callable<List<JsonObject>> job) {
        try {
            return job.call();
        } catch (Exception e) {
            return new ArrayList<>();
        }
    }

    private static HttpURLConnection open(String url, String ua) throws IOException {
        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
        con.setConnectTimeout(10000);
        con.setReadTimeout(25000);
        con.setRequestProperty("User-Agent", ua);
        con.setRequestProperty("Accept-Encoding", "identity");
        return con;
    }

    private static JsonElement get(String url) throws IOException {
        try (InputStream in = open(url, UA).getInputStream()) {
            return JsonParser.parseString(new String(readAll(in), StandardCharsets.UTF_8));
        }
    }

    private static JsonElement youtube(String host, String client, String version, String query, String params) throws IOException {
        JsonObject c = new JsonObject();
        c.addProperty("clientName", client);
        c.addProperty("clientVersion", version);
        c.addProperty("hl", "ru");
        c.addProperty("gl", "RU");
        JsonObject context = new JsonObject();
        context.add("client", c);
        JsonObject body = new JsonObject();
        body.add("context", context);
        body.addProperty("query", query);
        if (params != null) body.addProperty("params", params);
        HttpURLConnection con = open("https://" + host + "/youtubei/v1/search?prettyPrint=false", UA);
        con.setDoOutput(true);
        con.setRequestProperty("Content-Type", "application/json");
        con.setRequestProperty("Accept-Language", "ru-RU,ru;q=0.9,en;q=0.8");
        try (OutputStream out = con.getOutputStream()) {
            out.write(body.toString().getBytes(StandardCharsets.UTF_8));
        }
        try (InputStream in = con.getInputStream()) {
            return JsonParser.parseString(new String(readAll(in), StandardCharsets.UTF_8));
        }
    }

    static List<JsonObject> parseYtMusic(JsonElement data) {
        List<JsonObject> tracks = new ArrayList<>();
        for (JsonElement section : arr(data, "contents.tabbedSearchResultsRenderer.tabs.0.tabRenderer.content.sectionListRenderer.contents")) {
            for (JsonElement entry : arr(section, "musicShelfRenderer.contents")) {
                JsonElement item = at(entry, "musicResponsiveListItemRenderer");
                String id = str(item, "playlistItemData.videoId");
                String title = runs(item, "flexColumns.0.musicResponsiveListItemFlexColumnRenderer.text.runs");
                if (id.isEmpty() || title.isEmpty()) continue;
                long duration = 0;
                String artist = "";
                for (JsonElement run : arr(item, "flexColumns.1.musicResponsiveListItemFlexColumnRenderer.text.runs")) {
                    String t = str(run, "text").trim();
                    if (t.isEmpty() || t.equals("•") || t.equals("·")) continue;
                    long ms = durationMs(t);
                    if (ms > 0) duration = ms;
                    else if (artist.isEmpty() && !t.matches("(?iu)(Песня|Трек|Видео|Song|Video)")
                            && !t.toLowerCase(Locale.ROOT).matches(".*(прослушиван|просмотр|plays|views).*")) artist = t;
                }
                JsonArray thumbs = arr(item, "thumbnail.musicThumbnailRenderer.thumbnail.thumbnails");
                String art = thumbs.size() > 0 ? str(thumbs.get(thumbs.size() - 1), "url").replaceAll("=w\\d+-h\\d+[^&]*", "=w544-h544-l90-rj")
                        : "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
                String source = "https://music.youtube.com/watch?v=" + id;
                tracks.add(track("yt_music_", "YT_MUSIC", title, artist.isEmpty() ? "YouTube Music" : artist.replaceAll(" - Topic$", ""), duration, art, source, null, false));
                if (tracks.size() == 20) return tracks;
            }
        }
        return tracks;
    }

    static List<JsonObject> parseYouTube(JsonElement data) {
        List<JsonObject> tracks = new ArrayList<>();
        for (JsonElement section : arr(data, "contents.twoColumnSearchResultsRenderer.primaryContents.sectionListRenderer.contents")) {
            for (JsonElement entry : arr(section, "itemSectionRenderer.contents")) {
                JsonElement v = at(entry, "videoRenderer");
                String id = str(v, "videoId");
                String title = runs(v, "title.runs");
                long duration = durationMs(str(v, "lengthText.simpleText"));
                if (id.isEmpty() || title.isEmpty() || duration <= 0) continue;
                String artist = runs(v, "ownerText.runs").replaceAll(" - Topic$", "").trim();
                JsonArray thumbs = arr(v, "thumbnail.thumbnails");
                String art = thumbs.size() > 0 ? str(thumbs.get(thumbs.size() - 1), "url") : "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
                tracks.add(track("youtube_", "YOUTUBE", title, artist.isEmpty() ? "YouTube" : artist, duration, art,
                        "https://www.youtube.com/watch?v=" + id, null, false));
                if (tracks.size() == 20) return tracks;
            }
        }
        return tracks;
    }

    static List<JsonObject> parseDeezer(JsonElement data, String source) {
        List<JsonObject> tracks = new ArrayList<>();
        for (JsonElement i : arr(data, "data")) {
            String title = str(i, "title"), preview = str(i, "preview");
            if (title.isEmpty() || preview.isEmpty()) continue;
            String link = first(str(i, "link"), "https://www.deezer.com/track/" + str(i, "id"));
            String art = first(str(i, "album.cover_xl"), str(i, "album.cover_big"), str(i, "album.cover_medium"));
            tracks.add(track(source.toLowerCase(Locale.ROOT) + "_", source, title, first(str(i, "artist.name"), "Unknown Artist"),
                    number(str(i, "duration")) * 1000, art, link, preview, true));
        }
        return tracks;
    }

    static List<JsonObject> parseItunes(JsonElement data, String source) {
        List<JsonObject> tracks = new ArrayList<>();
        for (JsonElement i : arr(data, "results")) {
            String title = str(i, "trackName"), preview = str(i, "previewUrl");
            if (title.isEmpty() || preview.isEmpty()) continue;
            String link = first(str(i, "trackViewUrl"), "https://music.apple.com/track/" + str(i, "trackId"));
            tracks.add(track(source.toLowerCase(Locale.ROOT) + "_", source, title, first(str(i, "artistName"), "YouTube"),
                    number(str(i, "trackTimeMillis")), str(i, "artworkUrl100").replace("100x100bb", "600x600bb"), link, preview, true));
        }
        return tracks;
    }

    static List<JsonObject> parseAudius(JsonElement data) throws IOException {
        List<JsonObject> tracks = new ArrayList<>();
        for (JsonElement i : arr(data, "data")) {
            String id = str(i, "id"), title = str(i, "title");
            if (id.isEmpty() || title.isEmpty() || str(i, "is_streamable").equals("false")) continue;
            String permalink = str(i, "permalink");
            String link = "https://audius.co" + (permalink.isEmpty() ? "/tracks/" + id : permalink);
            String art = first(str(i, "artwork.480x480"), str(i, "artwork.1000x1000"), str(i, "artwork.150x150"));
            tracks.add(track("sc_", "SOUNDCLOUD", title, first(str(i, "user.name"), "SoundCloud"), number(str(i, "duration")) * 1000, art, link,
                    "https://discoveryprovider.audius.co/v1/tracks/" + enc(id) + "/stream?app_name=VibeMusic", false));
            if (tracks.size() == 15) break;
        }
        return tracks;
    }

    private static JsonObject track(String prefix, String source, String title, String artist, long duration,
                                    String art, String sourceUrl, String stream, boolean preview) {
        JsonObject t = new JsonObject();
        // hashCode совпадает с simpleHash из server.ts
        t.addProperty("id", prefix + sourceUrl.hashCode());
        t.addProperty("source", source);
        t.addProperty("title", title);
        t.addProperty("artist", artist);
        t.addProperty("durationMs", duration);
        t.addProperty("artworkUrl", art.isEmpty() ? null : art);
        t.addProperty("sourceUrl", sourceUrl);
        t.addProperty("streamUrl", stream);
        t.addProperty("isPreview", preview);
        return t;
    }

    static long durationMs(String text) {
        String t = text.trim();
        if (!t.matches("\\d{1,2}(:\\d{2}){1,2}")) return 0;
        long seconds = 0;
        for (String part : t.split(":")) seconds = seconds * 60 + Long.parseLong(part);
        return seconds * 1000;
    }

    private static long number(String s) {
        try {
            return Math.max(0, (long) Double.parseDouble(s));
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    private static String enc(String s) throws UnsupportedEncodingException {
        return URLEncoder.encode(s, "UTF-8").replace("+", "%20");
    }

    private static String first(String... values) {
        for (String v : values) {
            if (!v.isEmpty()) return v;
        }
        return "";
    }

    private static JsonElement at(JsonElement e, String path) {
        for (String key : path.split("\\.")) {
            if (e != null && e.isJsonObject()) e = e.getAsJsonObject().get(key);
            else if (e != null && e.isJsonArray() && key.matches("\\d+") && Integer.parseInt(key) < e.getAsJsonArray().size())
                e = e.getAsJsonArray().get(Integer.parseInt(key));
            else e = null;
        }
        return e == null ? com.google.gson.JsonNull.INSTANCE : e;
    }

    private static String str(JsonElement e, String path) {
        JsonElement v = at(e, path);
        return v.isJsonPrimitive() ? v.getAsString() : "";
    }

    private static JsonArray arr(JsonElement e, String path) {
        JsonElement v = at(e, path);
        return v.isJsonArray() ? v.getAsJsonArray() : new JsonArray();
    }

    private static String runs(JsonElement e, String path) {
        StringBuilder b = new StringBuilder();
        for (JsonElement run : arr(e, path)) b.append(str(run, "text"));
        return b.toString().trim();
    }
}
