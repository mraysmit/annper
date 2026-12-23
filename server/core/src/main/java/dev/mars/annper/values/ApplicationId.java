package dev.mars.annper.values;

import java.util.regex.Pattern;

/** The permanent ID of an application configuration, such as {@code ops}. */
public record ApplicationId(String value) {

    private static final Pattern FORMAT = Pattern.compile("[a-z][a-z0-9-]{0,63}");

    public ApplicationId {
        if (!FORMAT.matcher(value).matches()) {
            throw new IllegalArgumentException("An application ID is 1 to 64 lower-case letters, digits or hyphens and starts with a letter");
        }
    }

    @Override
    public String toString() {
        return value;
    }
}
