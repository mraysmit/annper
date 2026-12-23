package dev.mars.annper.values;

/** The person or service that acts, as the identity provider names it. */
public record SubjectId(String value) {

    public SubjectId {
        if (value.isBlank() || value.length() > 255) throw new IllegalArgumentException("A subject ID has 1 to 255 characters");
    }

    @Override
    public String toString() {
        return value;
    }
}
