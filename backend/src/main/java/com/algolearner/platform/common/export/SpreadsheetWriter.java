package com.algolearner.platform.common.export;

import java.io.IOException;
import java.util.List;

public interface SpreadsheetWriter extends AutoCloseable {
    void row(List<?> cells) throws IOException;
    void finish() throws IOException;
    @Override void close() throws IOException;
}
