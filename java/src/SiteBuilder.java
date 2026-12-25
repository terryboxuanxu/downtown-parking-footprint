import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.LocalDate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Build step for Downtown Parking Footprint.
 * Reads java/template/index.html, stamps the build date, the OSM fetch date
 * (taken from docs/data/index.json, written by python/build_data.py) and a content hash
 * of each script, and writes docs/index.html, docs/app.js (map) and docs/story.js (guided story)
 * for GitHub Pages. java/template/case-study.html becomes docs/case-study/index.html.
 */
public class SiteBuilder {
    // first 5 bytes of the SHA-256 of a file, so browsers fetch a script again after every change
    static String hash(Path p) throws IOException {
        try {
            byte[] d = java.security.MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(p));
            StringBuilder hx = new StringBuilder();
            for (int i = 0; i < 5; i++) { hx.append(String.format("%02x", d[i])); }
            return hx.toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            return LocalDate.now().toString();
        }
    }

    public static void main(String[] args) throws IOException {
        Path tpl = Paths.get("java", "template");
        Path index = Paths.get("docs", "data", "index.json");
        String json = Files.readString(index, StandardCharsets.UTF_8);

        String dataDate = "unknown";
        Matcher m = Pattern.compile("\"osmFetched\":\"(\\d{4}-\\d{2}-\\d{2})\"").matcher(json);
        if (m.find()) {
            dataDate = m.group(1);
        }
        Matcher from = Pattern.compile("\"osmFetchedFrom\":\"(\\d{4}-\\d{2}-\\d{2})\"").matcher(json);
        if (from.find() && !from.group(1).equals(dataDate)) {
            dataDate = from.group(1) + " to " + dataDate;
        }
        String today = LocalDate.now().toString();

        String html = Files.readString(tpl.resolve("index.html"), StandardCharsets.UTF_8)
            .replace("{{APP_VERSION}}", hash(tpl.resolve("app.js")))
            .replace("{{STORY_VERSION}}", hash(tpl.resolve("story.js")))
            .replace("{{BUILD_DATE}}", today)
            .replace("{{DATA_DATE}}", dataDate);
        Path out = Paths.get("docs", "index.html");
        Files.writeString(out, html, StandardCharsets.UTF_8);

        // the two scripts are copied as they are
        Files.copy(tpl.resolve("app.js"), Paths.get("docs", "app.js"), StandardCopyOption.REPLACE_EXISTING);
        Files.copy(tpl.resolve("story.js"), Paths.get("docs", "story.js"), StandardCopyOption.REPLACE_EXISTING);

        Path cs = tpl.resolve("case-study.html");
        if (Files.exists(cs)) {
            Path dir = Paths.get("docs", "case-study");
            Files.createDirectories(dir);
            Files.writeString(dir.resolve("index.html"), Files.readString(cs, StandardCharsets.UTF_8)
                .replace("{{BUILD_DATE}}", today).replace("{{DATA_DATE}}", dataDate), StandardCharsets.UTF_8);
        }
        System.out.println("wrote " + out + ", app.js, story.js (OSM data " + dataDate + ")");
    }
}
