package com.algolearner.platform.common.export;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;

public final class CsvSpreadsheetWriter implements SpreadsheetWriter {
    private final CSVPrinter printer;

    public CsvSpreadsheetWriter(Path path) throws IOException {
        var output = Files.newBufferedWriter(path, StandardCharsets.UTF_8);
        try {
            output.write('\uFEFF');
            printer = CSVFormat.RFC4180.print(output);
        } catch (IOException error) {
            try {
                output.close();
            } catch (IOException closeError) {
                error.addSuppressed(closeError);
            }
            throw error;
        }
    }

    @Override
    public void row(List<?> cells) throws IOException {
        printer.printRecord(cells.stream().map(value -> value instanceof String text ? safeText(text) : value).toList());
    }

    private static String safeText(String value) {
        for (int offset = 0; offset < value.length();) {
            int codePoint = value.codePointAt(offset);
            if (Character.isISOControl(codePoint) || "=+-@".indexOf(codePoint) >= 0) {
                return "'" + value;
            }
            if (!Character.isWhitespace(codePoint) && !Character.isSpaceChar(codePoint)) break;
            offset += Character.charCount(codePoint);
        }
        return value;
    }

    @Override
    public void finish() throws IOException {
        printer.flush();
    }

    @Override
    public void close() throws IOException {
        printer.close();
    }
}
