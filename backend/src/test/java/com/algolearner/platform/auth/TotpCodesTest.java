package com.algolearner.platform.auth;

import static org.assertj.core.api.Assertions.*;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class TotpCodesTest {
    private static final String RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

    @Test void matchesRfc6238Sha1VectorsWithSixDigitTruncation() {
        long[] times = {59, 1111111109, 1111111111, 1234567890, 2000000000, 20000000000L};
        String[] expected = {"287082", "081804", "050471", "005924", "279037", "353130"};
        for (int i = 0; i < times.length; i++)
            assertThat(TotpCodes.code(RFC_SECRET, times[i] / 30)).isEqualTo(expected[i]);
    }

    @Test void checksClockWindowAndRejectsReplayOrMalformedCodes() {
        Instant now = Instant.ofEpochSecond(1234567890);
        long step = now.getEpochSecond() / 30;
        assertThat(TotpCodes.acceptedStep(RFC_SECRET, TotpCodes.code(RFC_SECRET, step), now, -1)).isEqualTo(step);
        assertThat(TotpCodes.acceptedStep(RFC_SECRET, TotpCodes.code(RFC_SECRET, step - 1), now, -1)).isEqualTo(step - 1);
        assertThat(TotpCodes.acceptedStep(RFC_SECRET, TotpCodes.code(RFC_SECRET, step + 1), now, -1)).isEqualTo(step + 1);
        assertThat(TotpCodes.acceptedStep(RFC_SECRET, TotpCodes.code(RFC_SECRET, step), now, step)).isEqualTo(-1);
        assertThat(TotpCodes.acceptedStep(RFC_SECRET, "12345", now, -1)).isEqualTo(-1);
        assertThat(TotpCodes.acceptedStep(RFC_SECRET, null, now, -1)).isEqualTo(-1);
    }

    @Test void generatedSecretsHaveTwentyRandomBytesAndNoPadding() {
        String first = TotpCodes.newSecret();
        assertThat(first).matches("[A-Z2-7]{32}");
        assertThat(TotpCodes.newSecret()).isNotEqualTo(first);
    }
}
