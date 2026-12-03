package com.algolearner.platform.admin;

import com.algolearner.platform.common.dto.PageResponse;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;

import static org.assertj.core.api.Assertions.assertThat;

class PageResponseSerializationTest {
    private final ObjectMapper mapper = new ObjectMapper()
            .registerModule(new JavaTimeModule())
            .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, true);

    @Test
    void paginationSerializesIsFirstAndIsLastWithoutFirstOrLastAliases() throws Exception {
        var firstPage = PageResponse.fromPage(new PageImpl<>(List.of("a", "b"), PageRequest.of(0, 2), 5));
        var firstTree = mapper.readTree(mapper.writeValueAsString(firstPage)).path("data").path("pagination");

        assertThat(firstTree.has("isFirst")).isTrue();
        assertThat(firstTree.has("isLast")).isTrue();
        assertThat(firstTree.has("first")).isFalse();
        assertThat(firstTree.has("last")).isFalse();
        assertThat(firstTree.get("isFirst").asBoolean()).isTrue();
        assertThat(firstTree.get("isLast").asBoolean()).isFalse();
        assertThat(firstTree.get("page").asInt()).isEqualTo(0);
        assertThat(firstTree.get("size").asInt()).isEqualTo(2);
        assertThat(firstTree.get("totalElements").asLong()).isEqualTo(5L);
        assertThat(firstTree.get("totalPages").asInt()).isEqualTo(3);

        var lastPage = PageResponse.fromPage(new PageImpl<>(List.of("e"), PageRequest.of(2, 2), 5));
        var lastTree = mapper.readTree(mapper.writeValueAsString(lastPage)).path("data").path("pagination");

        assertThat(lastTree.has("isFirst")).isTrue();
        assertThat(lastTree.has("isLast")).isTrue();
        assertThat(lastTree.has("first")).isFalse();
        assertThat(lastTree.has("last")).isFalse();
        assertThat(lastTree.get("isFirst").asBoolean()).isFalse();
        assertThat(lastTree.get("isLast").asBoolean()).isTrue();
    }
}
