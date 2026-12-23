package dev.mars.annper.values;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class ValuesTest {

    @Test
    void digestIsSha256OfTheUtf8Text() {
        // The published test value for "abc" (FIPS 180-2).
        assertEquals("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", Digest.of("abc").value());
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "Ops", "1ops", "ops_1", "ops/1", "-ops"})
    void rejectsAMalformedApplicationId(String value) {
        assertThrows(IllegalArgumentException.class, () -> new ApplicationId(value));
    }
}
