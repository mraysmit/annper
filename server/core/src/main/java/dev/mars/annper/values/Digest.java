package dev.mars.annper.values;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.regex.Pattern;

/** The SHA-256 digest of some content, as 64 lower-case hexadecimal digits. Equal content has an equal digest. */
public record Digest(String value) {

    private static final Pattern FORMAT = Pattern.compile("[0-9a-f]{64}");

    public Digest {
        if (!FORMAT.matcher(value).matches()) throw new IllegalArgumentException("Not a SHA-256 digest");
    }

    public static Digest of(String content) {
        try {
            var sha256 = MessageDigest.getInstance("SHA-256");
            return new Digest(HexFormat.of().formatHex(sha256.digest(content.getBytes(StandardCharsets.UTF_8))));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("Every Java platform provides SHA-256", impossible);
        }
    }

    @Override
    public String toString() {
        return value;
    }
}
