package com.algolearner.platform.common.export;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.apache.commons.csv.CSVFormat;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class CsvSpreadsheetWriterTest {
    @TempDir Path directory;

    @ParameterizedTest
    @ValueSource(strings = {"=1", "+1", "-1", "@A1", "\ttext", "\rtext", "  \ttext", " \rtext",
            " \t\r=1", "  +1", "\u00a0@A1", "  \t"})
    void escapesUnsafeTextWithoutChangingOrdinaryCells(String unsafe) throws IOException {
        var path = directory.resolve("sheet.csv");
        try (var writer = new CsvSpreadsheetWriter(path)) {
            writer.row(List.of(unsafe, "  normal", "text\tvalue", -42, ""));
        }
        var csv = Files.readString(path);
        assertThat(csv).startsWith("\uFEFF");
        try (var records = CSVFormat.RFC4180.parse(new java.io.StringReader(csv.substring(1)))) {
            assertThat(records.getRecords().getFirst()).containsExactly("'" + unsafe, "  normal", "text\tvalue", "-42", "");
        }
    }
}
